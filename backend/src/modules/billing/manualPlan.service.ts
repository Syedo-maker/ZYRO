import type { PlanTier } from "@prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { PLAN_ORDER, PLANS, effectiveTier } from "../../lib/plans";
import { Errors } from "../../errors/AppError";
import { activatePlan, endPlan, nextPeriodEnd } from "./planActivation";

/**
 * Changing a store's plan by hand (the owners' decision of 2026-11-14): while ZYRO runs without Stripe
 * Billing, a platform admin moves a store to Pro or Business after it has paid another way (a bank
 * transfer, say), using scripts/set-plan.ts or the shop's page under Platform. A paid plan needs an end
 * date, exactly as a Stripe subscription has one; when it passes (plus the usual grace) the store is on
 * Free again by itself.
 *
 * A store with a live Stripe subscription is refused: Stripe's next webhook would overwrite the
 * change. Cancel the subscription first, or let Stripe manage that store. The change itself goes
 * through the shared plan switch (planActivation.ts), so it is in the plan audit log like every other.
 */
export async function setPlanByHand(storeId: string, tier: PlanTier, months = 1, by?: { userId: string; reason: string }) {
  if (!PLAN_ORDER.includes(tier)) throw Errors.validation(`Plan must be one of ${PLAN_ORDER.join(", ")}`);
  if (tier !== "FREE" && (!Number.isInteger(months) || months < 1 || months > 24)) throw Errors.validation("Months must be a whole number from 1 to 24");
  const store = await prismaUnscoped.tenant.findUnique({ where: { id: storeId }, select: { id: true, name: true, stripeSubscriptionId: true, plan: true, planExpiresAt: true, planProvisional: true } });
  if (!store) throw Errors.notFound("Store");
  if (store.stripeSubscriptionId) throw Errors.conflict("This shop has a Stripe subscription, which would overwrite a change made by hand. Cancel it in Stripe first.");

  const now = new Date();
  // A gift on top of a plan that still runs adds to it: nobody loses the days they paid for.
  const from = by && tier !== "FREE" ? nextPeriodEnd(store, tier, 0, now) : now;
  const until = tier === "FREE" ? null : new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, from.getUTCDate(), 23, 59, 59));
  const how = by
    ? { actor: { kind: "admin" as const, userId: by.userId }, action: "plan_set_by_admin", details: { reason: by.reason } }
    : { actor: { kind: "script" as const }, action: "plan_set_by_script", details: {} };
  const updated = await prismaUnscoped.$transaction((tx) =>
    tier === "FREE"
      ? endPlan(tx, { tenantId: storeId, ...how })
      : activatePlan(tx, { tenantId: storeId, tier: tier as "PRO" | "BUSINESS", until: until!, ...how, details: { ...how.details, months } }),
  );
  return { store: store.name, plan: PLANS[updated.plan].name, until: updated.planExpiresAt, effective: PLANS[effectiveTier(updated)].name };
}
