import { notDemoTenant } from "../../lib/demo";
import { prismaUnscoped } from "../../lib/prisma";
import { Product } from "../../models/Product.model";
import { currentMonth } from "../ai/ai.quota.service";

export const HELP_REASONS = ["domain_down", "stopped_selling", "plan_ending", "not_opened", "no_products"] as const;
export type HelpReason = (typeof HELP_REASONS)[number];

const DAY = 86_400_000;
/** A new shop is left in peace for a few days, and one that never got going is let go after two months. */
const NEW_SHOP_DAYS = { from: 3, to: 60 };
const PLAN_ENDS_WITHIN = 7 * DAY;
/** A shop that sold this much and then nothing for this long has a reason, and may not know it. */
const REGULAR = { orders: 10, quietFor: 14 * DAY };

/** The shops somebody at ZYRO could help right now, and with what. */
export async function shopsToHelp(now = new Date()): Promise<Map<string, HelpReason[]>> {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const running = { AND: [notDemoTenant, { pausedAt: null, deleteAt: null }] };
  const months = [0, 1, 2].map((n) => currentMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, 1))));
  const [failing, ending, closed, sold] = await Promise.all([
    prismaUnscoped.tenant.findMany({ where: { ...running, domainFailingAt: { not: null } }, select: { id: true } }),
    // A Stripe subscription renews by itself; a plan paid by transfer does not.
    prismaUnscoped.tenant.findMany({ where: { ...running, plan: { not: "FREE" }, stripeSubscriptionId: null, planExpiresAt: { gt: now, lte: new Date(now.getTime() + PLAN_ENDS_WITHIN) } }, select: { id: true } }),
    prismaUnscoped.tenant.findMany({ where: { ...running, isOpen: false, orderCounter: 0, createdAt: { gte: ago(NEW_SHOP_DAYS.to), lte: ago(NEW_SHOP_DAYS.from) } }, select: { id: true } }),
    prismaUnscoped.tenantMonthlyUsage.groupBy({ by: ["tenantId"], where: { month: { in: months }, tenant: running }, _sum: { onlineOrders: true, posOrders: true } }),
  ]);
  const regular = sold.filter((s) => (s._sum.onlineOrders ?? 0) + (s._sum.posOrders ?? 0) >= REGULAR.orders).map((s) => s.tenantId);
  const [stocked, selling] = await Promise.all([
    Product.distinct("storeId", { storeId: { $in: closed.map((t) => t.id) } }),
    prismaUnscoped.order.groupBy({ by: ["tenantId"], where: { tenantId: { in: regular }, createdAt: { gte: new Date(now.getTime() - REGULAR.quietFor) } } }),
  ]);
  const hasProducts = new Set(stocked.map(String));
  const sellsNow = new Set(selling.map((s) => s.tenantId));

  const found: Record<HelpReason, string[]> = {
    domain_down: failing.map((t) => t.id),
    stopped_selling: regular.filter((id) => !sellsNow.has(id)),
    plan_ending: ending.map((t) => t.id),
    not_opened: closed.map((t) => t.id).filter((id) => hasProducts.has(id)),
    no_products: closed.map((t) => t.id).filter((id) => !hasProducts.has(id)),
  };
  const shops = new Map<string, HelpReason[]>();
  for (const reason of HELP_REASONS) for (const id of found[reason]) shops.set(id, [...(shops.get(id) ?? []), reason]);
  return shops;
}
