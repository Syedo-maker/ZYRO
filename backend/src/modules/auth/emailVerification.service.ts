import { Prisma } from "@prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { DEMO_EMAIL_DOMAIN } from "../../lib/demo";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { Errors } from "../../errors/AppError";
import { claimCustomerRecords } from "../customers/customer.service";
import { emailedLink, hashLinkToken, newLinkToken } from "./linkToken";

/**
 * Showing that an email belongs to the person who signed up with it, and changing it.
 *
 * Signing up needs no confirmed email, so nobody waits for a message before they can start. What does need
 * one: opening a shop (stores/setup.service.ts), and seeing the orders placed as a guest with that email
 * (customers/customer.service.ts), which would otherwise be shown to anyone who types it at sign-up.
 *
 * - A link works once, for 3 days, and a newer one retires it. The person presses a button on the page it
 *   opens: a mail scanner that only follows links confirms nothing.
 * - A new email replaces the old one only when its own link is used. The old address is then told.
 */

const TTL_MS = 3 * 24 * 60 * 60 * 1000;
const INVALID = "This link is invalid or has expired. Ask for a new one from your account.";

/** A new link for this address: the secret for the email, and the row that stands for it. */
export function newConfirmation(userId: string, email: string) {
  const raw = newLinkToken();
  return { raw, data: { userId, email, tokenHash: hashLinkToken(raw), expiresAt: new Date(Date.now() + TTL_MS) } };
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Without email set up, development prints the link instead; production logs only that nothing was sent. */
async function deliver(mail: Mail, link?: string): Promise<void> {
  if (mail.to.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) return; // no such address exists
  if (emailStatus().configured) return getEmailGateway().send(mail);
  if (env.isProduction) logger.error({ missing: emailStatus().missing }, "[confirm email] email is not set up, so nothing was sent");
  else if (link) logger.warn(`[confirm email] email is not set up; development link for ${mail.to}: ${link}`);
}

function confirmMail(to: string, link: string, changing: boolean): Mail {
  const what = changing ? "Use this email for your ZYRO account?" : "Confirm your email";
  const about = changing ? `Someone logged in to ZYRO asked to change their account's email to ${to}.` : `Someone created a ZYRO account with ${to}.`;
  const notYou = "If it was not you, ignore this email and do not confirm.";
  return {
    to,
    subject: changing ? "Confirm your new email for ZYRO" : "Confirm your email for ZYRO",
    text: `${about}\n\nIf it was you, open this link within 3 days and press Confirm:\n${link}\n\n${notYou}`,
    html: emailHtml({ heading: what, blocks: [{ p: about }, { p: "The link works for 3 days." }, { button: "Confirm email", url: link }], footer: notYou }),
  };
}

function changedMail(to: string, newEmail: string): Mail {
  const about = `Your ZYRO account now uses ${newEmail}. This address no longer signs in to it.`;
  const notYou = "If it was not you, write to us from the contact page straight away.";
  const url = `${env.storefrontUrl.replace(/\/+$/, "")}/contact`;
  return {
    to,
    subject: "Your ZYRO email was changed",
    text: `${about}\n\n${notYou}\n${url}`,
    html: emailHtml({ heading: "Your email was changed", blocks: [{ p: about }, { p: notYou }, { button: "Contact us", url }], footer: "If it was you, there is nothing to do." }),
  };
}

const assertCanSend = () => {
  if (env.isProduction && !emailStatus().configured) throw Errors.serviceUnavailable("Emails cannot be sent right now. Try again later.");
};

export const emailVerificationService = {
  /** Makes a link for this address and retires the account's older ones. */
  async issue(userId: string, email: string): Promise<string> {
    const { raw, data } = newConfirmation(userId, email);
    await prismaUnscoped.$transaction([
      prismaUnscoped.emailVerification.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
      prismaUnscoped.emailVerification.create({ data }),
    ]);
    return raw;
  },

  /** Sends the link without making the request wait for the email provider. */
  send(to: string, raw: string, { storeId, changing = false }: { storeId?: string; changing?: boolean } = {}): void {
    const link = emailedLink("/verify-email", raw, storeId);
    void deliver(confirmMail(to, link, changing), link).catch((err: Error) => logger.error({ err: err.message }, "[confirm email] could not send a link"));
  },

  /** A new link: for the address the account is changing to when there is one, otherwise for its own. */
  async resend(userId: string, storeId?: string): Promise<{ email: string }> {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    const pending = await this.pendingChange(userId, user.email);
    if (!pending && user.emailVerifiedAt) throw Errors.conflict("Your email is already confirmed.");
    assertCanSend();
    const email = pending ?? user.email;
    this.send(email, await this.issue(userId, email), { storeId, changing: pending !== null });
    return { email };
  },

  /** The address this account asked to change to and has not confirmed yet. */
  async pendingChange(userId: string, currentEmail: string): Promise<string | null> {
    const link = await prismaUnscoped.emailVerification.findFirst({
      where: { userId, usedAt: null, expiresAt: { gt: new Date() }, email: { not: currentEmail } },
      select: { email: true },
    });
    return link?.email ?? null;
  },

  async requestChange(userId: string, email: string, password: string, storeId?: string): Promise<{ email: string }> {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true, platformRole: true } });
    if (user.platformRole === "SUPER_ADMIN") throw Errors.forbidden("A platform admin's email cannot be changed here.");
    if (!(await passwordLib.verify(password, user.passwordHash))) throw Errors.validation("That is not your current password.");
    if (email === user.email) throw Errors.conflict("Your account already uses this email.");
    if (await prismaUnscoped.user.findUnique({ where: { email }, select: { id: true } })) throw Errors.emailTaken();
    assertCanSend();
    this.send(email, await this.issue(userId, email), { storeId, changing: true });
    return { email };
  },

  /** The button on the page the link opens. Pressing it again after it worked says the same. */
  async confirm(rawToken: string): Promise<{ email: string }> {
    const link = await prismaUnscoped.emailVerification.findUnique({
      where: { tokenHash: hashLinkToken(rawToken) },
      select: { id: true, userId: true, email: true, usedAt: true, user: { select: { email: true, emailVerifiedAt: true } } },
    });
    if (!link) throw Errors.validation(INVALID);
    const { userId, email } = link;
    const oldEmail = link.user.email;
    if (oldEmail === email && link.user.emailVerifiedAt) return { email };

    const now = new Date();
    try {
      await prismaUnscoped.$transaction(async (tx) => {
        const claimed = await tx.emailVerification.updateMany({ where: { id: link.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
        if (claimed.count === 0) throw Errors.validation(INVALID);
        await tx.user.update({ where: { id: userId }, data: { email, emailVerifiedAt: now } });
        // A reset link sent to the old address must not open the account any more.
        if (email !== oldEmail) await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
        await claimCustomerRecords(tx, userId, email);
      });
    } catch (err) {
      // Someone else signed up with this address after the link was sent.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw Errors.emailTaken();
      throw err;
    }
    if (email !== oldEmail) await deliver(changedMail(oldEmail, email)).catch((err: Error) => logger.error({ err: err.message }, "[confirm email] could not tell the old address"));
    return { email };
  },
};
