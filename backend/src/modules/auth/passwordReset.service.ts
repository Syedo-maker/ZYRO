import crypto from "node:crypto";
import { prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { Errors } from "../../errors/AppError";
import { checkAdminPassword } from "../adminSecurity/adminPassword";
import { recordSecurityEvent, type Origin } from "../adminSecurity/securityAudit";
import { twoFactorService, type SecondFactor } from "../adminSecurity/twoFactor.service";

/**
 * Forgot and reset password (B1, 2026-11), for every kind of account (owner, staff and shopper all sign
 * in as a User; which stores they may then act in is worked out per request, as before).
 *
 * - The link carries a random 32-byte token; only its SHA-256 hash is stored.
 * - It works for 30 minutes and once. Asking for a new link retires every older unused one.
 * - A successful reset ends every session (all refresh tokens), so whoever had the old password is
 *   signed out at their next refresh.
 * - Asking for a link answers the same, in the same time, whether or not the email is registered; the
 *   email is sent after the response, so its delay cannot tell them apart either.
 * - The link always points at the configured web address (STOREFRONT_URL), never at a request header.
 *
 * A platform admin's reset (2026-12) also needs their two-step code when that is on, so the mailbox
 * alone cannot take over the platform; it uses the admin password rule, writes the security log, and
 * emails "your password was changed". Everyone else resets exactly as before.
 */

export const RESET_TTL_MS = 30 * 60 * 1000;
const TOKEN_BYTES = 32;

/** What anyone asking for a link is told, registered or not. */
export const RESET_REQUESTED_MESSAGE = "If this email is registered, we sent a reset link. It works for 30 minutes.";
/** What a wrong, used or expired link is told: one message, so a link's state is not revealed. */
export const RESET_INVALID_MESSAGE = "This reset link is invalid or has expired. Ask for a new one.";
/** A platform admin with two-step login on, resetting without a code. */
export const RESET_NEEDS_CODE_MESSAGE = "Enter a code from your authenticator app, or a recovery code, to change this password.";

const hashToken = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");

/** A store id from the page the request came from, so the link can bring a shopper back to that store's sign-in. */
const STORE_ID = /^[a-z0-9]{10,40}$/;

function resetLink(rawToken: string, storeId?: string): string {
  const base = env.storefrontUrl.replace(/\/+$/, "");
  const store = storeId && STORE_ID.test(storeId) ? `&store=${storeId}` : "";
  return `${base}/reset-password?token=${rawToken}${store}`;
}

/** "Your password was changed", for a platform admin. Without email set up nothing is sent, and the log says so. */
async function tellPasswordChanged(to: string): Promise<void> {
  if (!emailStatus().configured) {
    logger.warn("[password reset] a platform admin's password was changed; email is not set up, so no notice was sent");
    return;
  }
  await getEmailGateway().send({
    to,
    subject: "Your ZYRO password was changed",
    text:
      `The password of your ZYRO platform admin account was just changed, and every session was signed out.\n\n` +
      `If this was you, there is nothing to do.\n` +
      `If it was not you, follow "I think someone else got in" in the platform admin guide straight away.`,
    html: emailHtml({
      heading: "Your password was changed",
      blocks: [
        { p: "The password of your ZYRO platform admin account was just changed, and every session was signed out." },
        { p: 'If it was not you, follow "I think someone else got in" in the platform admin guide straight away.' },
      ],
      footer: "If this was you, there is nothing to do.",
    }),
  });
}

async function deliver(to: string, link: string): Promise<void> {
  const status = emailStatus();
  if (!status.configured) {
    // Never in production: there the link must only ever reach the inbox it was sent to.
    if (!env.isProduction) logger.warn(`[password reset] email is not set up (missing ${status.missing.join(", ")}); development link for ${to}: ${link}`);
    else logger.error({ missing: status.missing }, "[password reset] email is not set up, so a reset link could not be sent");
    return;
  }
  await getEmailGateway().send({
    to,
    subject: "Reset your ZYRO password",
    text:
      `Someone asked to reset the password for this email on ZYRO.\n\n` +
      `To choose a new password, open this link within 30 minutes:\n${link}\n\n` +
      `If it was not you, ignore this email: your password stays the same.`,
    html: emailHtml({
      heading: "Choose a new password",
      blocks: [{ p: "The link works once, for 30 minutes." }, { button: "Choose a new password", url: link }],
      footer: "If it was not you, ignore this email: your password stays the same.",
    }),
  });
}

export const passwordResetService = {
  /**
   * Starts a reset. Returns nothing the caller can use to tell whether the email is registered: the work
   * that differs (the token and the email) happens in the background, after the response.
   */
  async request(email: string, storeId?: string, origin: Origin = {}): Promise<void> {
    // Matched exactly as login matches it (auth.service.ts), so the account found is the one that signs in.
    const user = await prismaUnscoped.user.findUnique({ where: { email }, select: { id: true, email: true, platformRole: true } });
    if (!user) return;
    if (user.platformRole === "SUPER_ADMIN") {
      void recordSecurityEvent(prismaUnscoped, user.id, "admin.password_reset_requested", origin, { emailSetUp: emailStatus().configured }).catch(() => undefined);
    }
    void (async () => {
      const raw = crypto.randomBytes(TOKEN_BYTES).toString("base64url");
      const now = new Date();
      await prismaUnscoped.$transaction([
        // Older unused links stop working the moment a new one is asked for.
        prismaUnscoped.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } }),
        prismaUnscoped.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(raw), createdAt: now, expiresAt: new Date(now.getTime() + RESET_TTL_MS) } }),
      ]);
      await deliver(user.email, resetLink(raw, storeId));
    })().catch((err: Error) => logger.error({ err: err.message }, "[password reset] could not create or send a reset link"));
  },

  /**
   * What the reset page must ask for, for the holder of a link: a two-step code (a platform admin with
   * it on) and the stronger admin password rule. An invalid link asks for nothing extra.
   */
  async requirements(rawToken: string): Promise<{ secondFactor: boolean; adminPasswordRule: boolean }> {
    const token = await prismaUnscoped.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      select: { usedAt: true, expiresAt: true, user: { select: { id: true, platformRole: true } } },
    });
    if (!token || token.usedAt || token.expiresAt <= new Date() || token.user.platformRole !== "SUPER_ADMIN") return { secondFactor: false, adminPasswordRule: false };
    return { secondFactor: await twoFactorService.isEnabled(token.user.id), adminPasswordRule: true };
  },

  /** Sets the new password if the link is valid, unused and unexpired, then ends every session. */
  async reset(rawToken: string, newPassword: string, factor: SecondFactor = {}, origin: Origin = {}): Promise<void> {
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const token = await prismaUnscoped.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, usedAt: true, expiresAt: true, user: { select: { email: true, platformRole: true } } },
    });
    if (!token) throw Errors.validation(RESET_INVALID_MESSAGE);
    const admin = token.user.platformRole === "SUPER_ADMIN";
    if (admin) {
      // Checked before the code, so a dead link never uses up a code; the link is only used up on success.
      if (token.usedAt || token.expiresAt <= now) throw Errors.validation(RESET_INVALID_MESSAGE);
      const rule = checkAdminPassword(newPassword, token.user.email);
      if (!rule.ok) throw Errors.validation(rule.problems.join(" "));
      if (await twoFactorService.isEnabled(token.userId)) {
        if (!factor.code && !factor.recoveryCode) throw Errors.validation(RESET_NEEDS_CODE_MESSAGE);
        if (!(await twoFactorService.verify(token.userId, factor, origin))) {
          await recordSecurityEvent(prismaUnscoped, token.userId, "admin.sign_in_failed", origin, { reason: "code", during: "password_reset" });
          throw Errors.validation("That code did not work. Use the newest code from your authenticator app, or a recovery code.");
        }
      }
    }
    const passwordHash = await passwordLib.hash(newPassword);
    await prismaUnscoped.$transaction(async (tx) => {
      // Claiming the link and checking it are one statement, so two uses at once cannot both succeed.
      const claimed = await tx.passwordResetToken.updateMany({ where: { id: token.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (claimed.count === 0) throw Errors.validation(RESET_INVALID_MESSAGE);
      await tx.user.update({ where: { id: token.userId }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({ where: { userId: token.userId, usedAt: null }, data: { usedAt: now } });
      await tx.refreshToken.deleteMany({ where: { userId: token.userId } }); // every session ends
    });
    if (admin) {
      await recordSecurityEvent(prismaUnscoped, token.userId, "admin.password_reset", origin, { sessionsEnded: true });
      await tellPasswordChanged(token.user.email).catch((err: Error) => logger.error({ err: err.message }, "[password reset] could not send the password-changed notice"));
    }
  },
};
