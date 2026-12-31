import type { PlanTier } from '../types/billing'

/**
 * What each plan button on Plan and billing does (Prompt 9, Issue 2).
 *
 * A plan button either works or is visibly disabled with a short, honest reason next to it, never
 * silently dead. Which ways to pay exist comes from the server (card payments through Stripe, or Pro
 * by bank or wallet transfer), so a button switches on by itself the day payments are set up, with no
 * change here. Pure functions, tested in tests/planButtons.test.ts.
 */

export interface PaymentsAvailable {
  /** Card payments through Stripe. */
  card: boolean
  /** Pro by bank or wallet transfer, approved by a person. */
  transfer: boolean
}

export type PlanButton =
  /** The store is on this plan. */
  | { kind: 'current' }
  /** Nothing to press: the Free plan, seen from a paid plan. */
  | { kind: 'none' }
  /** Buy it by card (Stripe's own page). */
  | { kind: 'card' }
  /** Pay for Pro by transfer (/admin/upgrade). */
  | { kind: 'transfer' }
  /** On a card subscription already: change it through Manage subscription. */
  | { kind: 'change-subscription' }
  /** Visibly disabled, with the reason shown beside it. */
  | { kind: 'unavailable'; reason: string }

const PLAN_NAMES: Record<PlanTier, string> = { FREE: 'Free', PRO: 'Pro', BUSINESS: 'Business' }

/** The reason shown under a plan button while that plan cannot be bought. */
export function unavailableReason(tier: PlanTier): string {
  return `${PLAN_NAMES[tier]} upgrade will be available soon. Payments are not set up yet.`
}

export const PACK_UNAVAILABLE_REASON = 'AI packs will be available soon. Payments are not set up yet.'

export function planButton(tier: PlanTier, currentTier: PlanTier, payments: PaymentsAvailable): PlanButton {
  if (tier === currentTier) return { kind: 'current' }
  if (tier === 'FREE') return { kind: 'none' }
  if (currentTier !== 'FREE') {
    // Moving between paid plans only works through a card subscription's own settings.
    return payments.card ? { kind: 'change-subscription' } : { kind: 'unavailable', reason: unavailableReason(tier) }
  }
  if (payments.card) return { kind: 'card' }
  if (tier === 'PRO' && payments.transfer) return { kind: 'transfer' }
  return { kind: 'unavailable', reason: unavailableReason(tier) }
}

/** AI packs are sold by card only. */
export function packButton(payments: PaymentsAvailable): { enabled: true } | { enabled: false; reason: string } {
  return payments.card ? { enabled: true } : { enabled: false, reason: PACK_UNAVAILABLE_REASON }
}

/** The one line under the landing page's prices: how paid plans are paid today, and nothing more. */
export function landingPaymentsNote(payments: PaymentsAvailable): string {
  if (payments.card) return 'Paid plans are billed in US dollars through Stripe; the rupee figures are an approximation at the rate shown.'
  if (payments.transfer) return 'Pro is paid by bank or wallet transfer from your dashboard, and a person confirms it. Card payments are not set up yet.'
  return 'Paid plans are not on sale yet. Every shop starts on Free, and upgrades open in your dashboard once payments are set up.'
}

/** Where a landing page plan button goes: an owner to their own plans, anyone who may open a shop to sign-up. Staff buy no plan: no button. */
export function landingPlanLink(signedInOwner: boolean, mayStart: boolean): string | null {
  return signedInOwner ? '/admin/billing' : mayStart ? '/register' : null
}
