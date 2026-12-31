import { isIPv4, isIPv6 } from "node:net";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Request } from "express";

/**
 * The security log for platform admin accounts (2026-12), and two-step login changes of every account. An entry says who, what and when, with the
 * start of the address and the browser, so an admin can spot a sign-in that was not theirs. It never
 * holds a password, a code, a token, a link or a secret: callers pass only these fields, and `details`
 * is limited to short plain values.
 */
export type SecurityAction =
  | "admin.created"
  | "admin.removed"
  | "admin.sign_in"
  | "admin.sign_in_failed"
  | "admin.sign_out"
  | "admin.password_reset_requested"
  | "admin.password_reset"
  | "admin.password_reset_terminal"
  | "admin.two_factor_enabled"
  | "admin.two_factor_disabled_terminal"
  | "admin.recovery_code_used"
  | "admin.recovery_codes_renewed"
  | "admin.two_factor_disabled"
  | "admin.shop_viewed"
  | "admin.shop_plan_set"
  | "admin.shop_paused"
  | "admin.shop_unpaused"
  | "admin.owner_two_factor_removed"
  | "account.two_factor_enabled"
  | "account.two_factor_disabled"
  | "account.recovery_code_used"
  | "account.recovery_codes_renewed";

type Db = Pick<PrismaClient, "securityAuditEvent">;
type Detail = string | number | boolean | null;

/** "203.0.113.7" becomes "203.0.113.x"; an IPv6 address keeps its first three groups. */
export function ipPrefix(ip: string | undefined): string | null {
  if (!ip) return null;
  const plain = ip.replace(/^::ffff:/, "");
  if (isIPv4(plain)) return `${plain.split(".").slice(0, 3).join(".")}.x`;
  if (isIPv6(plain)) return `${plain.split(":").slice(0, 3).join(":")}::x`;
  return null;
}

export interface Origin {
  ip?: string;
  userAgent?: string;
}

export const originOf = (req: Request): Origin => ({ ip: req.ip, userAgent: req.get("user-agent") ?? undefined });

/** From a terminal command on the operator's own machine. */
export const TERMINAL: Origin = { userAgent: "terminal command" };

export async function recordSecurityEvent(db: Db, userId: string | null, action: SecurityAction, origin: Origin = {}, details: Record<string, Detail> = {}): Promise<void> {
  await db.securityAuditEvent.create({
    data: {
      userId,
      action,
      ipPrefix: ipPrefix(origin.ip),
      userAgent: origin.userAgent?.slice(0, 200) ?? null,
      details: Object.keys(details).length ? (details as Prisma.InputJsonObject) : undefined,
    },
  });
}
