import type { PrismaClient } from "@prisma/client";
import { password as passwordLib } from "../../lib/password";
import { checkAdminPassword } from "./adminPassword";
import { recordSecurityEvent, TERMINAL } from "./securityAudit";

/**
 * What the platform admin terminal command does (scripts/platform-admin.ts, 2026-12). It is the only
 * way a platform admin is made: no web page, API route or sign-up form can set platformRole. Every
 * function takes the command's own database connection, so it works against any database the operator
 * points it at, and needs no other settings. Passwords arrive from hidden prompts, are checked, hashed
 * with the platform's usual bcrypt, and never stored, logged or returned.
 */

const DEMO_EMAIL_DOMAIN = "demo.zyro.local";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AdminCommandError extends Error {}

export interface PasswordVerdict {
  ok: boolean;
  problems: string[];
}

/** The admin password rule, plus: not the password of any demo account on this database. */
export async function judgeAdminPassword(db: PrismaClient, email: string, password: string): Promise<PasswordVerdict> {
  const { problems } = checkAdminPassword(password, email);
  if (problems.length === 0) {
    const demoUsers = await db.user.findMany({ where: { email: { endsWith: `@${DEMO_EMAIL_DOMAIN}` } }, select: { passwordHash: true }, take: 50 });
    for (const u of demoUsers) {
      if (await passwordLib.verify(password, u.passwordHash)) {
        problems.push("This is the password of the demo accounts. Choose a different one.");
        break;
      }
    }
  }
  return { ok: problems.length === 0, problems };
}

async function findAdmin(db: PrismaClient, email: string) {
  const user = await db.user.findFirst({ where: { email: { equals: email.trim(), mode: "insensitive" } }, select: { id: true, email: true, platformRole: true } });
  // The same answer whether the email is unknown or belongs to someone who is not an admin.
  if (!user || user.platformRole !== "SUPER_ADMIN") throw new AdminCommandError("There is no platform admin with this email. Nothing was changed.");
  return user;
}

/** Ends every session of the account: refresh tokens and unused reset links. */
async function endSessions(db: PrismaClient, userId: string) {
  await db.refreshToken.deleteMany({ where: { userId } });
  await db.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
}

export const adminAccounts = {
  async list(db: PrismaClient) {
    const admins = await db.user.findMany({ where: { platformRole: "SUPER_ADMIN" }, select: { id: true, email: true, createdAt: true, adminTwoFactor: { select: { enabledAt: true } } }, orderBy: { createdAt: "asc" } });
    return admins.map((a) => ({ email: a.email, createdAt: a.createdAt, twoFactor: !!a.adminTwoFactor?.enabledAt }));
  },

  /** Makes THE platform admin: a new account with no store. Refuses an email already in use, or a second admin. */
  async create(db: PrismaClient, emailInput: string, password: string) {
    const email = emailInput.trim();
    if (!EMAIL.test(email) || email.length > 254) throw new AdminCommandError("That does not look like an email address.");
    if (email.toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`)) throw new AdminCommandError("A demo address cannot be the platform admin.");
    const existing = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (existing) throw new AdminCommandError("An account with this email already exists. The platform admin must be a new account with no store: use another email.");
    const admins = await db.user.count({ where: { platformRole: "SUPER_ADMIN" } });
    if (admins > 0) throw new AdminCommandError("A platform admin already exists. There is only one: remove it first (npm run admin -- remove) if it must be replaced.");
    const verdict = await judgeAdminPassword(db, email, password);
    if (!verdict.ok) throw new AdminCommandError(verdict.problems.join(" "));
    const user = await db.user.create({ data: { email, name: "Platform admin", passwordHash: await passwordLib.hash(password), platformRole: "SUPER_ADMIN" } });
    await recordSecurityEvent(db, user.id, "admin.created", TERMINAL);
    return { email: user.email };
  },

  /** Way 2 of recovery: a new password for an existing platform admin, typed at a hidden prompt. Ends every session. */
  async resetPassword(db: PrismaClient, emailInput: string, password: string) {
    const admin = await findAdmin(db, emailInput);
    const verdict = await judgeAdminPassword(db, admin.email, password);
    if (!verdict.ok) throw new AdminCommandError(verdict.problems.join(" "));
    await db.user.update({ where: { id: admin.id }, data: { passwordHash: await passwordLib.hash(password) } });
    await endSessions(db, admin.id);
    await recordSecurityEvent(db, admin.id, "admin.password_reset_terminal", TERMINAL);
    return { email: admin.email };
  },

  /** Lost phone: two-step login off (secret and recovery codes deleted), every session ended. Set it up again after signing in. */
  async disableTwoFactor(db: PrismaClient, emailInput: string) {
    const admin = await findAdmin(db, emailInput);
    await db.adminRecoveryCode.deleteMany({ where: { userId: admin.id } });
    const { count } = await db.adminTwoFactor.deleteMany({ where: { userId: admin.id } });
    await endSessions(db, admin.id);
    await recordSecurityEvent(db, admin.id, "admin.two_factor_disabled_terminal", TERMINAL, { wasOn: count > 0 });
    return { email: admin.email, wasOn: count > 0 };
  },

  /** Takes the platform admin role away (the account stays, as an ordinary account), and ends its sessions. */
  async remove(db: PrismaClient, emailInput: string) {
    const admin = await findAdmin(db, emailInput);
    await db.user.update({ where: { id: admin.id }, data: { platformRole: "USER" } });
    await db.adminRecoveryCode.deleteMany({ where: { userId: admin.id } });
    await db.adminTwoFactor.deleteMany({ where: { userId: admin.id } });
    await endSessions(db, admin.id);
    await recordSecurityEvent(db, admin.id, "admin.removed", TERMINAL);
    return { email: admin.email };
  },
};
