import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { accessToken } from "../../lib/jwt";
import { refreshToken as refreshTokenLib } from "../../lib/refreshToken";
import { Errors } from "../../errors/AppError";
import { tenantContext } from "../../lib/tenantContext";
import { emailVerificationService, newConfirmation } from "./emailVerification.service";
import { inventoryService } from "../inventory/inventory.service";
import type { RegisterInput, RegisterCustomerInput, LoginInput } from "./auth.validation";
import { sessionService, type Device } from "./session.service";
import { twoFactorChallenge } from "../adminSecurity/challenge";
import { recordSecurityEvent, type Origin } from "../adminSecurity/securityAudit";
import { twoFactorService, type SecondFactor } from "../adminSecurity/twoFactor.service";

/** How long a rotated refresh token keeps working after it was used (see refresh). */
export const REFRESH_REUSE_GRACE_MS = 30_000;

interface Session {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: { id: string; email: string; name: string | null };
}

/** An account with two-step login on: the password was right, now a code is needed. */
export interface TwoFactorNeeded {
  twoFactorRequired: true;
  challenge: string;
  platformAdmin: boolean;
}

async function issueSession(userId: string, email: string, name: string | null, device: Device): Promise<Session> {
  const { raw, hash, expiresAt } = refreshTokenLib.generate();
  await prisma.refreshToken.create({ data: { userId, tokenHash: hash, expiresAt, sessionId: device.sessionId, startedAt: device.startedAt, userAgent: device.userAgent?.slice(0, 300) } });

  return {
    accessToken: accessToken.sign(userId),
    refreshToken: raw,
    refreshTokenExpiresAt: expiresAt,
    user: { id: userId, email, name },
  };
}

export const authService = {
  /** Creates a User (merchant owner) and their first Tenant in one transaction. */
  async register(input: RegisterInput, origin: Origin = {}): Promise<Session> {
    const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
    if (existingEmail) throw Errors.emailTaken();

    const existingSlug = await prisma.tenant.findUnique({ where: { slug: input.storeSlug } });
    if (existingSlug) throw Errors.slugTaken();

    const passwordHash = await passwordLib.hash(input.password);

    const { user, confirm } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: { email: input.email, passwordHash },
      });
      const tenant = await tx.tenant.create({
        data: { name: input.storeName, slug: input.storeSlug, ownerId: createdUser.id, currency: input.currency ?? "USD", isOpen: !env.isProduction && (input.open ?? true) },
      });
      // Location is tenant-scoped, and no request-level tenant context exists yet at
      // registration, so open one for the store that was just created.
      await tenantContext.run(tenant.id, () => inventoryService.createDefaultLocation(tx, tenant.id));
      const link = newConfirmation(createdUser.id, createdUser.email);
      await tx.emailVerification.create({ data: link.data });
      return { user: createdUser, confirm: link.raw };
    });
    emailVerificationService.send(user.email, confirm);

    return issueSession(user.id, user.email, user.name, { userAgent: origin.userAgent });
  },

  /** Creates a shopper's account (a User with no store) and signs them in. */
  async registerCustomer(input: RegisterCustomerInput, origin: Origin = {}): Promise<Session> {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw Errors.emailTaken();
    const passwordHash = await passwordLib.hash(input.password);
    try {
      const { user, confirm } = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash } });
        const link = newConfirmation(user.id, user.email);
        await tx.emailVerification.create({ data: link.data });
        return { user, confirm: link.raw };
      });
      emailVerificationService.send(user.email, confirm, { storeId: input.storeId });
      return issueSession(user.id, user.email, user.name, { userAgent: origin.userAgent });
    } catch (err) {
      // Two sign-ups with the same email at once: the second hits the unique key.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw Errors.emailTaken();
      throw err;
    }
  },

  /**
   * Checks the password. An account with two-step login on gets a 5-minute challenge instead of a
   * session (completeTwoFactor). A platform admin's sign-ins, failures included, go into the security log.
   */
  async login(input: LoginInput, origin: Origin = {}): Promise<Session | TwoFactorNeeded> {
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      await passwordLib.burnTime(input.password);
      throw Errors.invalidCredentials();
    }

    const valid = await passwordLib.verify(input.password, user.passwordHash);
    const admin = user.platformRole === "SUPER_ADMIN";
    if (!valid) {
      if (admin) await recordSecurityEvent(prismaUnscoped, user.id, "admin.sign_in_failed", origin, { reason: "password" });
      throw Errors.invalidCredentials();
    }

    if (await twoFactorService.isEnabled(user.id)) return { twoFactorRequired: true, challenge: twoFactorChallenge.sign(user.id), platformAdmin: admin };
    if (admin) await recordSecurityEvent(prismaUnscoped, user.id, "admin.sign_in", origin, { twoFactor: false });
    return issueSession(user.id, user.email, user.name, { userAgent: origin.userAgent });
  },

  /** The second step: the challenge from login, and an app or recovery code. */
  async completeTwoFactor(challenge: string, factor: SecondFactor, origin: Origin = {}): Promise<Session> {
    const userId = twoFactorChallenge.verify(challenge);
    if (!userId) throw Errors.unauthorized("This sign-in took too long or is not valid. Enter your email and password again.");
    const user = await prismaUnscoped.user.findUnique({ where: { id: userId } });
    if (!user) throw Errors.unauthorized("This sign-in is not valid. Enter your email and password again.");
    const how = await twoFactorService.verify(user.id, factor, origin);
    const admin = user.platformRole === "SUPER_ADMIN";
    if (!how) {
      if (admin) await recordSecurityEvent(prismaUnscoped, user.id, "admin.sign_in_failed", origin, { reason: "code" });
      throw Errors.unauthorized("That code did not work. Use the newest code from your authenticator app, or a recovery code.");
    }
    if (admin) await recordSecurityEvent(prismaUnscoped, user.id, "admin.sign_in", origin, { twoFactor: true, with: how });
    return issueSession(user.id, user.email, user.name, { userAgent: origin.userAgent });
  },

  /**
   * Rotates the refresh token, with a short grace period for the old one.
   *
   * Every refresh gives the browser a new token. The old one is not deleted at once: it keeps working
   * for REFRESH_REUSE_GRACE_MS (30 seconds), never longer than it would have anyway, then it is dead.
   * A browser can be left holding the old token through no fault of its own: the page changes while
   * the answer with the new cookie is on its way (the server has rotated, the cookie is never stored),
   * or two tabs of one browser refresh at the same moment with the same cookie. Deleting the old token
   * at once signed those visitors out (the known issue found 2026-12-17; root cause 2026-12-29).
   *
   * Uses updateMany (reports a count, never throws when the row is already gone). A count of 0 means
   * either the token is already inside its grace period (fine: refresh again) or it was removed in the
   * meantime by a sign-out or a password reset (refused, so a sign-out is never undone).
   */
  async refresh(rawRefreshToken: string, origin: Origin = {}): Promise<Session> {
    const tokenHash = refreshTokenLib.hash(rawRefreshToken);
    const now = new Date();
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing || existing.expiresAt <= now) {
      throw Errors.invalidRefreshToken();
    }

    const graceEnds = new Date(now.getTime() + REFRESH_REUSE_GRACE_MS);
    const { count } = await prisma.refreshToken.updateMany({
      where: { id: existing.id, expiresAt: { gt: graceEnds } },
      data: { expiresAt: graceEnds },
    });
    if (count === 0) {
      const stillValid = await prisma.refreshToken.count({ where: { id: existing.id, expiresAt: { gt: now } } });
      if (stillValid === 0) throw Errors.invalidRefreshToken();
    }

    await sessionService.forgetExpired(existing.userId);
    return issueSession(existing.user.id, existing.user.email, existing.user.name, { sessionId: existing.sessionId, startedAt: existing.startedAt, userAgent: origin.userAgent });
  },

  async logout(rawRefreshToken: string, origin: Origin = {}): Promise<void> {
    const tokenHash = refreshTokenLib.hash(rawRefreshToken);
    const session = await prisma.refreshToken.findUnique({ where: { tokenHash }, select: { userId: true, sessionId: true, user: { select: { platformRole: true } } } });
    // Deletes silently if already gone (e.g. double logout): logout is idempotent.
    const { count } = await prisma.refreshToken.deleteMany({ where: { tokenHash } });
    // The tokens this device rotated in the last 30 seconds still work for their grace period (see
    // refresh); a sign-out ends them too, so nothing from before it can start a new session.
    if (session) await sessionService.end(session.userId, session.sessionId);
    if (count > 0 && session?.user.platformRole === "SUPER_ADMIN") await recordSecurityEvent(prismaUnscoped, session.userId, "admin.sign_out", origin);
  },
};
