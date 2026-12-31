import type { PlanTier } from "@prisma/client";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { PLANS } from "../../lib/plans";
import { prismaUnscoped } from "../../lib/prisma";
import { SHOP_URL_FIELDS, shopUrl, siteUrl } from "../../lib/shopUrl";
import { tenantContext } from "../../lib/tenantContext";
import { activityService } from "../activity/activity.service";
import { recordSecurityEvent, type Origin, type SecurityAction } from "../adminSecurity/securityAudit";
import { twoFactorService } from "../adminSecurity/twoFactor.service";
import { billingService } from "../billing/billing.service";
import { setPlanByHand } from "../billing/manualPlan.service";
import { planPaymentsService } from "../planPayments/planPayments.service";
import { tellOwner } from "../stores/owner.email";
import { setupService } from "../stores/setup.service";
import { currentMonth } from "../ai/ai.quota.service";
import { shopsToHelp } from "./shopHealth";

export interface Admin {
  userId: string;
  origin: Origin;
}

const VIEWED = "opened the shop's support page";
const DAY = 86_400_000;
const date = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function shopOf(id: string) {
  const shop = await prismaUnscoped.tenant.findUnique({
    where: { id },
    select: {
      id: true, name: true, currency: true, createdAt: true, isOpen: true, deleteAt: true, pausedAt: true, pausedReason: true, openBeforePause: true,
      domainFailingAt: true, stripeSubscriptionId: true, ...SHOP_URL_FIELDS,
      owner: { select: { id: true, name: true, email: true, emailVerifiedAt: true, platformRole: true } },
    },
  });
  if (!shop) throw Errors.notFound("Shop");
  return shop;
}
type Shop = Awaited<ReturnType<typeof shopOf>>;

/** Both sides can read what was done: the owner in the shop's activity, ZYRO in its security log. */
async function record(shop: Shop, admin: Admin, action: SecurityAction, what: string, details: Record<string, string | number> = {}) {
  await recordSecurityEvent(prismaUnscoped, admin.userId, action, admin.origin, { shop: shop.slug, ...details });
  await activityService.addFromZyro(shop.id, what);
}

/**
 * One shop, for whoever answers its owner at ZYRO. How the shop is set up and what it pays, never its
 * customers or what they ordered. Its owner sees in their activity that ZYRO looked, and everything it did.
 */
export const shopSupportService = {
  async view(id: string, admin: Admin) {
    const shop = await shopOf(id);
    const lately = await prismaUnscoped.shopActivity.findFirst({ where: { tenantId: id, who: "ZYRO", what: VIEWED, createdAt: { gte: new Date(Date.now() - DAY) } }, select: { id: true } });
    if (!lately) await record(shop, admin, "admin.shop_viewed", VIEWED);

    const [billing, setup, help, twoStep, lastSeen, team, orders, payments, activity] = await Promise.all([
      tenantContext.run(id, () => billingService.overview(id)),
      tenantContext.run(id, () => setupService.get(id)),
      shopsToHelp(),
      twoFactorService.isEnabled(shop.owner.id),
      prismaUnscoped.refreshToken.findFirst({ where: { userId: shop.owner.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
      prismaUnscoped.staffMember.count({ where: { tenantId: id } }),
      prismaUnscoped.tenantMonthlyUsage.findMany({ where: { tenantId: id }, select: { month: true, onlineOrders: true, posOrders: true } }),
      prismaUnscoped.planPaymentRequest.findMany({
        where: { tenantId: id, status: { notIn: ["awaiting_proof", "cancelled"] } },
        orderBy: { createdAt: "desc" }, take: 10,
        select: { id: true, referenceCode: true, amountMinor: true, currency: true, status: true, submittedAt: true, periodEnd: true },
      }),
      activityService.list(id, { limit: 20 }),
    ]);
    const count = (rows: typeof orders) => rows.reduce((n, r) => n + r.onlineOrders + r.posOrders, 0);
    return {
      id, name: shop.name, slug: shop.slug, url: shopUrl(shop), currency: shop.currency, createdAt: shop.createdAt,
      open: shop.isOpen, deleteAt: shop.deleteAt, paused: shop.pausedAt ? { at: shop.pausedAt, reason: shop.pausedReason ?? "" } : null,
      help: help.get(id) ?? [],
      owner: { name: shop.owner.name, email: shop.owner.email, emailConfirmed: shop.owner.emailVerifiedAt !== null, twoStep, lastSeenAt: lastSeen?.createdAt ?? null },
      team,
      plan: { tier: billing.plan.tier, name: billing.plan.name, paidUntil: billing.plan.paidUntil, paidWithStripe: shop.stripeSubscriptionId !== null },
      usage: billing.usage,
      missing: setup.steps.filter((s) => s.required && !s.done).map((s) => s.id),
      domain: shop.customDomain ? { name: shop.customDomain, ready: shop.domainReadyAt !== null, failingSince: shop.domainFailingAt } : null,
      orders: { total: count(orders), thisMonth: count(orders.filter((o) => o.month === currentMonth())) },
      planPayments: payments,
      activity: activity.data,
    };
  },

  async givePlan(id: string, admin: Admin, input: { plan: PlanTier; months: number; reason: string }) {
    const shop = await shopOf(id);
    // Where plan payments are set up, the people who may decide them are the ones who may give a plan.
    if (env.planPayments.approverEmails.length > 0) await planPaymentsService.assertApprover(admin.userId);
    const { until } = await setPlanByHand(id, input.plan, input.months, { userId: admin.userId, reason: input.reason });
    const name = PLANS[input.plan].name;
    await record(shop, admin, "admin.shop_plan_set", until ? `set the plan to ${name} until ${date(until)}` : `set the plan to ${name}`, { plan: name, months: until ? input.months : 0, reason: input.reason });
    void tellOwner(
      shop.owner.email,
      until ? `${shop.name} is on ${name} until ${date(until)}` : `${shop.name} is on ${name} now`,
      until ? "ZYRO set this plan for you. There is nothing to pay for it." : "Nothing in your shop was deleted.",
      { button: "See your plan", url: `${siteUrl()}/admin/billing` },
    );
  },

  /** Keeps the shop closed until ZYRO opens it again. Emails to its customers that still wait are not sent. */
  async pause(id: string, admin: Admin, reason: string) {
    const shop = await shopOf(id);
    if (shop.pausedAt) throw Errors.conflict("This shop is paused already.");
    await prismaUnscoped.$transaction([
      prismaUnscoped.tenant.update({ where: { id }, data: { pausedAt: new Date(), pausedReason: reason, openBeforePause: shop.isOpen, isOpen: false } }),
      prismaUnscoped.campaignEmail.updateMany({ where: { tenantId: id, status: "PENDING" }, data: { status: "FAILED", lastError: "The shop was paused" } }),
    ]);
    await record(shop, admin, "admin.shop_paused", `paused the shop: ${reason}`, { reason });
    void tellOwner(shop.owner.email, `${shop.name} is paused`, `${reason}\n\nCustomers see that your shop is closed, and you cannot open it for now. Your orders and your register still work.`, { button: "Open your dashboard", url: `${siteUrl()}/admin/dashboard` });
  },

  async unpause(id: string, admin: Admin) {
    const shop = await shopOf(id);
    if (!shop.pausedAt) throw Errors.conflict("This shop is not paused.");
    const open = shop.openBeforePause && !shop.deleteAt;
    await prismaUnscoped.tenant.update({ where: { id }, data: { pausedAt: null, pausedReason: null, openBeforePause: false, isOpen: open } });
    await record(shop, admin, "admin.shop_unpaused", "ended the pause");
    void tellOwner(shop.owner.email, `${shop.name} is no longer paused`, open ? "Your shop is open again." : "You can open your shop again when you are ready.", { button: "Open your dashboard", url: `${siteUrl()}/admin/dashboard` });
  },

  /** For an owner who lost their phone and their recovery codes. Every device is logged out, and they are told. */
  async removeTwoStep(id: string, admin: Admin) {
    const shop = await shopOf(id);
    if (shop.owner.platformRole === "SUPER_ADMIN") throw Errors.forbidden("Two-step login stays on for a platform admin.");
    if (!(await twoFactorService.isEnabled(shop.owner.id))) throw Errors.conflict("Two-step login is off for this owner.");
    await twoFactorService.remove(shop.owner.id);
    await prismaUnscoped.refreshToken.deleteMany({ where: { userId: shop.owner.id } });
    await record(shop, admin, "admin.owner_two_factor_removed", "turned off the owner's two-step login");
    void tellOwner(shop.owner.email, "Two-step login is off", "ZYRO turned it off because you asked for help logging in. Log in with your password and turn it on again. If you did not ask, choose a new password straight away.", {
      button: "Choose a new password",
      url: `${siteUrl()}/forgot-password`,
    });
  },
};
