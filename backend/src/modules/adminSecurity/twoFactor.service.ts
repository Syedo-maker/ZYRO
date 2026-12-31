import { prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { getRedis } from "../../lib/redis";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { matchStep, newSecret, otpauthUri } from "./totp";
import { open, parseKey, seal } from "./secretBox";
import { hashRecoveryCode, looksLikeRecoveryCode, newRecoveryCodes } from "./recoveryCodes";
import { tellTwoFactorChanged } from "./twoFactor.email";
import { recordSecurityEvent, type Origin } from "./securityAudit";

/**
 * Two-step login, for every account: a code from an authenticator app, or a single-use recovery code,
 * after the password. (It began as platform admins only, 2026-12, which is why its tables are called
 * AdminTwoFactor and AdminRecoveryCode.)
 *
 * Wrong codes are counted per account in Redis: after 5 in 15 minutes, codes are refused until the
 * 15 minutes are up, whatever the address. This lock is always on, also where other limits are off.
 */
export const MAX_CODE_FAILURES = 5;
const FAILURE_WINDOW_SECONDS = 15 * 60;

const failKey = (userId: string) => `${env.rateLimit.prefix}two-factor-fail:${userId}`;

function key(): Buffer {
  const k = parseKey(env.twoFactorKey);
  if (!k) throw Errors.serviceUnavailable("Two-step login is not set up on this server yet (TWO_FACTOR_KEY is missing).");
  return k;
}

async function assertNotLocked(userId: string): Promise<void> {
  const redis = getRedis();
  const failures = Number(await redis.get(failKey(userId)));
  if (failures >= MAX_CODE_FAILURES) throw Errors.tooManyRequests(Math.max(1, await redis.ttl(failKey(userId))));
}

async function countFailure(userId: string): Promise<void> {
  const redis = getRedis();
  const n = await redis.incr(failKey(userId));
  if (n === 1) await redis.expire(failKey(userId), FAILURE_WINDOW_SECONDS);
}

async function replaceRecoveryCodes(userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await prismaUnscoped.$transaction([
    prismaUnscoped.adminRecoveryCode.deleteMany({ where: { userId } }),
    prismaUnscoped.adminRecoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: hashRecoveryCode(c) })) }),
  ]);
  return codes;
}

/** Written as "admin." for the platform admin, whose log is on the Security page, and "account." for everyone else. */
async function log(userId: string, event: "two_factor_enabled" | "two_factor_disabled" | "recovery_code_used" | "recovery_codes_renewed", origin: Origin, details?: Record<string, number>) {
  const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, select: { platformRole: true } });
  await recordSecurityEvent(prismaUnscoped, userId, `${user?.platformRole === "SUPER_ADMIN" ? "admin" : "account"}.${event}`, origin, details);
}

/** With the password, so that someone who finds a computer logged in cannot lock its owner out, or turn it off. */
async function assertPassword(userId: string, password: string) {
  const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true, platformRole: true } });
  if (!(await passwordLib.verify(password, user.passwordHash))) throw Errors.validation("That is not your password.");
  return user;
}

export interface SecondFactor {
  code?: string;
  recoveryCode?: string;
}

export const twoFactorService = {
  /** Whether the server can do two-step login at all (TWO_FACTOR_KEY is set). */
  available: (): boolean => parseKey(env.twoFactorKey) !== null,

  async isEnabled(userId: string): Promise<boolean> {
    const row = await prismaUnscoped.adminTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true } });
    return !!row?.enabledAt;
  },

  async status(userId: string) {
    const row = await prismaUnscoped.adminTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true } });
    const recoveryCodesLeft = row?.enabledAt ? await prismaUnscoped.adminRecoveryCode.count({ where: { userId, usedAt: null } }) : 0;
    return { available: twoFactorService.available(), enabled: !!row?.enabledAt, enabledAt: row?.enabledAt ?? null, recoveryCodesLeft };
  },

  /** Step 1: a new secret for the app (as a QR code link and as text). Nothing is switched on yet. */
  async beginSetup(userId: string, password: string) {
    const { email } = await assertPassword(userId, password);
    if (await twoFactorService.isEnabled(userId)) throw Errors.conflict("Two-step login is already on.");
    const secret = newSecret();
    const secretEnc = seal(secret, key());
    await prismaUnscoped.adminTwoFactor.upsert({
      where: { userId },
      create: { userId, secretEnc },
      update: { secretEnc, enabledAt: null, lastUsedStep: null },
    });
    return { secret, otpauthUri: otpauthUri(secret, email) };
  },

  /** Step 2: the first code from the app proves it is set up; then it is on, with new recovery codes (shown once). */
  async enable(userId: string, code: string, origin: Origin) {
    const row = await prismaUnscoped.adminTwoFactor.findUnique({ where: { userId } });
    if (!row) throw Errors.conflict("Start the setup first.");
    if (row.enabledAt) throw Errors.conflict("Two-step login is already on.");
    await assertNotLocked(userId);
    const step = matchStep(open(row.secretEnc, key()), code, Date.now(), null);
    if (step === null) {
      await countFailure(userId);
      throw Errors.validation("That code did not match. Check the time on your phone and try the newest code.");
    }
    await prismaUnscoped.adminTwoFactor.update({ where: { userId }, data: { enabledAt: new Date(), lastUsedStep: step } });
    const recoveryCodes = await replaceRecoveryCodes(userId);
    await log(userId, "two_factor_enabled", origin);
    void tellTwoFactorChanged(userId, true);
    return { recoveryCodes };
  },

  /**
   * Checks the second step for a sign-in or a password reset: an app code (each works once) or a
   * recovery code (each works once). Returns how it was proved, or null if it was not.
   */
  async verify(userId: string, factor: SecondFactor, origin: Origin): Promise<"app" | "recovery_code" | null> {
    const row = await prismaUnscoped.adminTwoFactor.findUnique({ where: { userId } });
    if (!row?.enabledAt) return null;
    await assertNotLocked(userId);
    if (factor.code) {
      const step = matchStep(open(row.secretEnc, key()), factor.code, Date.now(), row.lastUsedStep);
      // Recording the step and checking nobody used it first are one statement, so a code works once.
      const claimed =
        step === null
          ? 0
          : (await prismaUnscoped.adminTwoFactor.updateMany({ where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] }, data: { lastUsedStep: step } })).count;
      if (claimed === 1) return "app";
    } else if (factor.recoveryCode && looksLikeRecoveryCode(factor.recoveryCode)) {
      const used = await prismaUnscoped.adminRecoveryCode.updateMany({ where: { userId, codeHash: hashRecoveryCode(factor.recoveryCode), usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 1) {
        const left = await prismaUnscoped.adminRecoveryCode.count({ where: { userId, usedAt: null } });
        await log(userId, "recovery_code_used", origin, { codesLeft: left });
        return "recovery_code";
      }
    }
    await countFailure(userId);
    return null;
  },

  /** New recovery codes (the old ones stop working), after a code from the app. */
  async renewRecoveryCodes(userId: string, code: string, origin: Origin) {
    if ((await twoFactorService.verify(userId, { code }, origin)) !== "app") throw Errors.validation("That code did not match. Use the newest code from your authenticator app.");
    const recoveryCodes = await replaceRecoveryCodes(userId);
    await log(userId, "recovery_codes_renewed", origin);
    return { recoveryCodes };
  },

  /** Off, with the password and a code. The platform admin's can only be turned off from the terminal. */
  async disable(userId: string, password: string, factor: SecondFactor, origin: Origin): Promise<void> {
    const user = await assertPassword(userId, password);
    if (user.platformRole === "SUPER_ADMIN") throw Errors.forbidden("Two-step login stays on for a platform admin.");
    if (!(await twoFactorService.verify(userId, factor, origin))) throw Errors.validation("That code did not match. Use the newest code from your authenticator app.");
    await twoFactorService.remove(userId);
    await log(userId, "two_factor_disabled", origin);
    void tellTwoFactorChanged(userId, false);
  },

  async remove(userId: string): Promise<void> {
    await prismaUnscoped.$transaction([prismaUnscoped.adminTwoFactor.deleteMany({ where: { userId } }), prismaUnscoped.adminRecoveryCode.deleteMany({ where: { userId } })]);
  },
};
