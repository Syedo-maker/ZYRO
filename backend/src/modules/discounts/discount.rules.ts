import type { DiscountType } from "@prisma/client";
import { discountCentsFor } from "../commerce/pricing.service";

/**
 * The rules a discount must pass, as pure functions: no database, no clock of their own, so every rule can
 * be tested in isolation. One discount per order, no stacking, and no partial application: it either applies
 * to the whole order or is refused.
 */
export interface DiscountCodeState {
  type: DiscountType;
  value: number;
  active: boolean;
  startsAt?: Date | null;
  expiresAt: Date | null;
  minSubtotalCents: number | null;
  /** Null means unlimited. */
  usageLimit: number | null;
  /** Orders that have already used the code. */
  usageCount: number;
  /** Checkouts in progress that will use it (they hold a use until they finish or lapse). */
  reserved: number;
  /** BUY_X_GET_Y only. */
  buyQuantity?: number | null;
  getQuantity?: number | null;
  productIds?: string[];
}

/** What a discount needs to know of a cart line. */
export interface DiscountLine {
  productId: string;
  unitPrice: number;
  quantity: number;
}

export type DiscountRejection = "inactive" | "not_started" | "expired" | "used_up" | "below_minimum" | "too_few_items";

export type DiscountVerdict =
  | { ok: true; discountCents: number }
  | { ok: false; reason: DiscountRejection; message: string };

/** Codes are typed by people: case and stray spaces must not matter. */
export const normalizeCode = (raw: string): string => raw.trim().toUpperCase();

/** How many more times a code can be used right now, or null when it has no limit. */
export function usesLeft(state: Pick<DiscountCodeState, "usageLimit" | "usageCount" | "reserved">): number | null {
  return state.usageLimit === null ? null : Math.max(0, state.usageLimit - state.usageCount - state.reserved);
}

/**
 * "Buy 2, get 1 free": of every three units that count, one is free, and the free ones are the cheapest.
 * Null when the cart has too few of them.
 */
export function buyGetCents(state: Pick<DiscountCodeState, "buyQuantity" | "getQuantity" | "productIds">, lines: DiscountLine[]): number | null {
  const buy = state.buyQuantity ?? 0;
  const get = state.getQuantity ?? 0;
  if (buy < 1 || get < 1) return null;
  const only = state.productIds?.length ? new Set(state.productIds) : null;
  const counted = lines.filter((l) => !only || only.has(l.productId)).sort((a, b) => a.unitPrice - b.unitPrice);
  let free = Math.floor(counted.reduce((n, l) => n + l.quantity, 0) / (buy + get)) * get;
  if (free === 0) return null;
  let cents = 0;
  for (const l of counted) {
    const n = Math.min(free, l.quantity);
    cents += n * Math.round(l.unitPrice * 100);
    free -= n;
    if (free === 0) break;
  }
  return cents;
}

/** `lines` is absent when only a cart's total is known: then a buy-and-get offer passes, worth nothing yet. */
export function evaluateDiscountCode(state: DiscountCodeState, subtotalCents: number, now: Date, lines?: DiscountLine[]): DiscountVerdict {
  if (!state.active) return { ok: false, reason: "inactive", message: "This discount code is no longer available." };
  if (state.startsAt && state.startsAt.getTime() > now.getTime()) {
    return { ok: false, reason: "not_started", message: "This discount code cannot be used yet." };
  }
  if (state.expiresAt && state.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "expired", message: "This discount code has expired." };
  }
  if (usesLeft(state) === 0) {
    return { ok: false, reason: "used_up", message: "This discount code has reached its usage limit." };
  }
  if (state.minSubtotalCents !== null && subtotalCents < state.minSubtotalCents) {
    return {
      ok: false,
      reason: "below_minimum",
      message: `This discount code needs a subtotal of at least ${(state.minSubtotalCents / 100).toFixed(2)}.`,
    };
  }
  if (state.type === "FREE_SHIPPING") return { ok: true, discountCents: 0 };
  if (state.type === "BUY_X_GET_Y") {
    const cents = lines ? buyGetCents(state, lines) : 0;
    if (cents === null) {
      const units = (state.buyQuantity ?? 0) + (state.getQuantity ?? 0);
      return { ok: false, reason: "too_few_items", message: `This discount code needs ${units} ${state.productIds?.length ? "of the offer's items" : "items"} in the cart: buy ${state.buyQuantity}, get ${state.getQuantity} free.` };
    }
    return { ok: true, discountCents: cents };
  }
  return { ok: true, discountCents: discountCentsFor({ type: state.type, value: state.value }, subtotalCents) };
}

/** Where a code stands, for the merchant's list. */
export type DiscountStatus = "active" | "inactive" | "scheduled" | "expired" | "used_up";

export function statusOf(state: Omit<DiscountCodeState, "reserved" | "minSubtotalCents">, now: Date): DiscountStatus {
  if (!state.active) return "inactive";
  if (state.expiresAt && state.expiresAt.getTime() <= now.getTime()) return "expired";
  if (state.usageLimit !== null && state.usageCount >= state.usageLimit) return "used_up";
  if (state.startsAt && state.startsAt.getTime() > now.getTime()) return "scheduled";
  return "active";
}
