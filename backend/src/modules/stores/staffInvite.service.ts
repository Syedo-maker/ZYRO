import { Prisma, type StaffInvite } from "@prisma/client";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { tenantContext } from "../../lib/tenantContext";
import { activityService } from "../activity/activity.service";
import { password as passwordLib } from "../../lib/password";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { ROLE_PERMISSIONS, type StaffRole } from "../../lib/staffRoles";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { AppError, Errors } from "../../errors/AppError";
import { emailedLink, hashLinkToken, newLinkToken } from "../auth/linkToken";
import { planService } from "../billing/plan.service";
import { claimCustomerRecords } from "../customers/customer.service";

/**
 * Joining a shop's staff by email. The person chooses their own password, so the owner never knows it.
 *
 * - A link works once, for 7 days. Inviting the same email again replaces it.
 * - The link came by email, so using it shows the email is theirs. An account that never confirmed this
 *   email may belong to someone else who only typed it: joining then sets a new password and logs every
 *   device out, like a password reset, so that person does not get into the shop.
 */

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const INVALID = "This invitation is no longer valid. Ask the shop owner to send a new one.";

const toView = (i: StaffInvite) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt.toISOString(), expired: i.expiresAt <= new Date() });

async function deliver(to: string, shop: string, role: string, link: string): Promise<void> {
  if (!emailStatus().configured) return logger.warn(`[staff invite] email is not set up; development link for ${to}: ${link}`);
  const about = `${shop} invited you to join its team on ZYRO as a ${role}.`;
  const notYou = "If you do not know this shop, ignore this email.";
  await getEmailGateway().send({
    to,
    subject: `Join ${shop} on ZYRO`,
    text: `${about}\n\nTo join, open this link within 7 days:\n${link}\n\n${notYou}`,
    html: emailHtml({ heading: `Join ${shop}`, blocks: [{ p: about }, { p: "The link works for 7 days." }, { button: "Join the team", url: link }], footer: notYou }),
  });
}

/** The invitation behind a link, and the account that has its email, if any. */
async function open(rawToken: string) {
  const invite = await prismaUnscoped.staffInvite.findUnique({ where: { tokenHash: hashLinkToken(rawToken) }, include: { tenant: { select: { name: true, ownerId: true } } } });
  if (!invite || invite.expiresAt <= new Date()) throw Errors.validation(INVALID);
  const user = await prismaUnscoped.user.findUnique({ where: { email: invite.email }, select: { id: true, emailVerifiedAt: true, platformRole: true } });
  return { invite, user, needsPassword: !user || (!user.emailVerifiedAt && user.platformRole !== "SUPER_ADMIN") };
}

export const staffInvite = {
  async list(tenantId: string) {
    return (await prisma.staffInvite.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } })).map(toView);
  },

  async send(tenantId: string, ownerId: string, { email, role }: { email: string; role: StaffRole }) {
    const [owner, tenant, member] = await Promise.all([
      prismaUnscoped.user.findUniqueOrThrow({ where: { id: ownerId }, select: { email: true, emailVerifiedAt: true } }),
      prismaUnscoped.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } }),
      prisma.staffMember.findFirst({ where: { tenantId, user: { email } }, select: { id: true } }),
    ]);
    // The invitation goes to an address the owner typed, so the shop must first be someone we can reach.
    if (!owner.emailVerifiedAt) throw Errors.conflict("Confirm your own email first. You can ask for the link in Your account.");
    if (owner.email === email) throw Errors.conflict("The shop owner already has full access and does not need a staff role");
    if (member) throw new AppError(409, "https://zyro.dev/errors/already-staff", "User is already staff at this shop");
    const waiting = await prisma.staffInvite.count({ where: { tenantId, email: { not: email }, expiresAt: { gt: new Date() } } });
    await planService.assertCanAddStaff(tenantId, waiting);
    if (env.isProduction && !emailStatus().configured) throw Errors.serviceUnavailable("Emails cannot be sent right now. Try again later.");

    const raw = newLinkToken();
    const data = { role, tokenHash: hashLinkToken(raw), expiresAt: new Date(Date.now() + TTL_MS) };
    const invite = await prismaUnscoped.staffInvite.upsert({ where: { tenantId_email: { tenantId, email } }, create: { tenantId, email, ...data }, update: data });
    void deliver(email, tenant.name, role, emailedLink("/join", raw)).catch((err: Error) => logger.error({ err: err.message }, "[staff invite] could not send an invitation"));
    return toView(invite);
  },

  async cancel(tenantId: string, id: string): Promise<void> {
    const { count } = await prisma.staffInvite.deleteMany({ where: { id, tenantId } });
    if (count === 0) throw Errors.notFound("Invitation");
  },

  /** What the page a link opens shows. Only the holder of the link sees it. */
  async read(rawToken: string) {
    const { invite, needsPassword } = await open(rawToken);
    return { shop: invite.tenant.name, email: invite.email, role: invite.role, needsPassword };
  },

  async accept({ token, name, password }: { token: string; name?: string; password?: string }) {
    const { invite, user, needsPassword } = await open(token);
    const { tenantId, email } = invite;
    if (needsPassword && !password) throw Errors.validation("Choose a password to join.");
    await tenantContext.run(tenantId, () => planService.assertCanAddStaff(tenantId));

    const passwordHash = needsPassword ? await passwordLib.hash(password!) : undefined;
    const now = new Date();
    try {
      await prismaUnscoped.$transaction(async (tx) => {
        // Deleting the row is what uses the link, so two presses at once cannot both succeed.
        const used = await tx.staffInvite.deleteMany({ where: { id: invite.id, tokenHash: invite.tokenHash, expiresAt: { gt: now } } });
        if (used.count === 0) throw Errors.validation(INVALID);
        let userId = user?.id;
        if (!userId) {
          userId = (await tx.user.create({ data: { email, name, passwordHash: passwordHash!, emailVerifiedAt: now } })).id;
        } else if (passwordHash) {
          // Only while it is still unconfirmed: it may have been confirmed since the page was opened.
          const taken = await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { passwordHash, emailVerifiedAt: now, ...(name ? { name } : {}) } });
          if (taken.count === 0) throw Errors.conflict("This account was just confirmed. Open the link again.");
          await tx.emailVerification.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
          await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
          await tx.refreshToken.deleteMany({ where: { userId } });
        }
        if (passwordHash) await claimCustomerRecords(tx, userId, email);
        if (userId !== invite.tenant.ownerId) {
          const permissions = ROLE_PERMISSIONS[invite.role as StaffRole];
          await tx.staffMember.upsert({ where: { tenantId_userId: { tenantId, userId } }, create: { tenantId, userId, permissions }, update: { permissions } });
        }
      });
    } catch (err) {
      // Someone signed up with this email while the page was open.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw Errors.conflict("An account with this email was just made. Open the link again.");
      throw err;
    }
    const joined = await prismaUnscoped.user.findUnique({ where: { email }, select: { id: true } });
    if (joined) await activityService.add(tenantId, joined.id, `joined the team as a ${invite.role}`);
    return { storeId: tenantId, email, role: invite.role };
  },
};
