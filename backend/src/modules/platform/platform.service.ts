import type { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prismaUnscoped } from "../../lib/prisma";
import { notDemoTenant, sqlNotDemo } from "../../lib/demo";
import { Product } from "../../models/Product.model";
import { AI_TOKEN_COST_USD, PLANS, PLAN_ORDER, effectiveTier } from "../../lib/plans";
import { currentMonth } from "../ai/ai.quota.service";
import { jobsService } from "./jobs.service";
import { shopsToHelp } from "./shopHealth";

/**
 * The platform operator's view (Part A): how many stores there are, what they pay and how much
 * they use, as per-store TOTALS. It deliberately reads nothing about any store's customers or
 * orders beyond a count and a sum: no names, emails, addresses, order contents or shoppers. It is
 * the one place that queries across tenants, which is why every query here is an aggregate and
 * the routes are limited to SUPER_ADMIN (middleware/requireSuperAdmin.middleware.ts).
 *
 * Since Part B the figures come from the monthly counters (TenantMonthlyUsage), kept up to date
 * when each order, refund and return is written, so this view reads a handful of small rows
 * instead of adding up every order on the platform. "Sales" follow the analytics definition: an
 * order's total including tax and shipping, gross of refunds.
 */

interface CounterSum {
  tenantId?: string;
  orders: number;
  gross: string;
  refunded: string;
}

const MONTHS_SHOWN = 12;

export const SHOP_FILTERS = ["paid", "help", "paused"] as const;
type ShopFilter = (typeof SHOP_FILTERS)[number];

const like = (q: string) => ({ contains: q, mode: "insensitive" as const });

export const platformService = {
  /** ZYRO at a glance: what waits for somebody, and how it grew month by month. */
  async summary(now = new Date()) {
    const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => currentMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS_SHOWN - 1 - i), 1))));
    const since = new Date(`${months[0]}-01T00:00:00.000Z`);
    // Real stores only: the demo stores (lib/demo.ts) never move a platform figure.
    const [tenants, usage, ai, planPayments, feedback, failedJobs, help] = await Promise.all([
      prismaUnscoped.tenant.findMany({ where: notDemoTenant, select: { plan: true, planExpiresAt: true, planProvisional: true, createdAt: true } }),
      prismaUnscoped.$queryRaw<{ month: string; sold: number; orders: number }[]>`
        SELECT u."month", count(*)::int AS sold, sum(u."onlineOrders" + u."posOrders")::int AS orders
        FROM "TenantMonthlyUsage" u JOIN "Tenant" t ON t."id" = u."tenantId"
        WHERE u."month" >= ${months[0]} AND u."onlineOrders" + u."posOrders" > 0 AND ${sqlNotDemo("t")}
        GROUP BY u."month"`,
      prismaUnscoped.aiUsageQuota.groupBy({ by: ["month"], where: { month: { gte: months[0] }, tenant: notDemoTenant }, _sum: { inputTokens: true, outputTokens: true } }),
      prismaUnscoped.planPaymentRequest.count({ where: { status: "pending" } }),
      prismaUnscoped.feedback.count({ where: { status: "new" } }),
      jobsService.failedCount(),
      shopsToHelp(now),
    ]);
    const storesByPlan = Object.fromEntries(PLAN_ORDER.map((t) => [t, 0])) as Record<string, number>;
    const newShops = new Map<string, number>();
    let monthlyRecurringCents = 0;
    for (const t of tenants) {
      const tier = effectiveTier(t);
      storesByPlan[tier]++;
      monthlyRecurringCents += PLANS[tier].priceCents;
      if (t.createdAt >= since) newShops.set(currentMonth(t.createdAt), (newShops.get(currentMonth(t.createdAt)) ?? 0) + 1);
    }
    return {
      stores: tenants.length,
      storesByPlan,
      monthlyRecurringRevenue: monthlyRecurringCents / 100,
      waiting: { planPayments, feedback, failedJobs, shopsToHelp: help.size },
      // Orders only: stores sell in different currencies, so a platform-wide sales sum would mix them.
      months: months.map((month) => {
        const u = usage.find((r) => r.month === month);
        const tokens = ai.find((r) => r.month === month)?._sum;
        const aiCost = (tokens?.inputTokens ?? 0) * AI_TOKEN_COST_USD.input + (tokens?.outputTokens ?? 0) * AI_TOKEN_COST_USD.output;
        return { month, newShops: newShops.get(month) ?? 0, shopsThatSold: u?.sold ?? 0, orders: u?.orders ?? 0, aiCostUsd: Math.round(aiCost * 100) / 100 };
      }),
    };
  },

  async tenants(opts: { limit: number; offset: number; q?: string; show?: ShopFilter }) {
    const month = currentMonth();
    const help = await shopsToHelp();
    const views: Record<ShopFilter, Prisma.TenantWhereInput> = {
      paid: { plan: { not: "FREE" }, planExpiresAt: { gt: new Date(Date.now() - env.billing.graceHours * 3_600_000) } },
      help: { id: { in: [...help.keys()] } },
      paused: { pausedAt: { not: null } },
    };
    const where = {
      AND: [
        notDemoTenant,
        opts.show ? views[opts.show] : {},
        // An owner who writes for help is found by the email they wrote from.
        opts.q ? { OR: [{ name: like(opts.q) }, { slug: like(opts.q) }, { customDomain: like(opts.q) }, { owner: { email: like(opts.q) } }] } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      prismaUnscoped.tenant.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: opts.offset,
        take: opts.limit,
        select: { id: true, name: true, slug: true, currency: true, plan: true, planExpiresAt: true, createdAt: true, isOpen: true, pausedAt: true },
      }),
      prismaUnscoped.tenant.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);

    const sums = (monthOnly: boolean) =>
      prismaUnscoped.$queryRaw<CounterSum[]>`
        SELECT u."tenantId", COALESCE(sum(u."onlineOrders" + u."posOrders"), 0)::int AS orders,
               COALESCE(sum(u."grossSales"), 0)::text AS gross, COALESCE(sum(u."refundTotal"), 0)::text AS refunded
        FROM "TenantMonthlyUsage" u
        WHERE u."tenantId" = ANY(${ids}::text[]) AND (${!monthOnly} OR u."month" = ${month})
        GROUP BY u."tenantId"`;

    const [allRows, monthRows, productRows, quotaRows] = ids.length
      ? await Promise.all([
          sums(false),
          sums(true),
          Product.aggregate<{ _id: string; n: number }>([{ $match: { storeId: { $in: ids } } }, { $group: { _id: "$storeId", n: { $sum: 1 } } }]),
          prismaUnscoped.aiUsageQuota.findMany({ where: { tenantId: { in: ids }, month } }),
        ])
      : [[], [], [], []];
    const allTime = new Map(allRows.map((r) => [r.tenantId, r]));
    const current = new Map(monthRows.map((r) => [r.tenantId, r]));
    const products = new Map(productRows.map((r) => [r._id, r.n]));
    const quotas = new Map(quotaRows.map((r) => [r.tenantId, r]));

    return {
      data: rows.map((t) => {
        const tier = effectiveTier(t);
        const a = allTime.get(t.id);
        const m = current.get(t.id);
        const q = quotas.get(t.id);
        return {
          id: t.id,
          name: t.name,
          slug: t.slug,
          currency: t.currency,
          plan: PLANS[tier].name,
          paidUntil: t.planExpiresAt,
          createdAt: t.createdAt,
          open: t.isOpen,
          paused: t.pausedAt !== null,
          help: help.get(t.id) ?? [],
          products: products.get(t.id) ?? 0,
          orders: a?.orders ?? 0,
          grossSales: Number(a?.gross ?? 0),
          refunds: Number(a?.refunded ?? 0),
          ordersThisMonth: m?.orders ?? 0,
          salesThisMonth: Number(m?.gross ?? 0),
          aiGenerationsUsed: q?.generationsUsed ?? 0,
          aiChatMessagesUsed: q?.chatMessagesUsed ?? 0,
          aiTokensUsed: (q?.inputTokens ?? 0) + (q?.outputTokens ?? 0),
        };
      }),
      pagination: { total, limit: opts.limit, offset: opts.offset },
    };
  },
};
