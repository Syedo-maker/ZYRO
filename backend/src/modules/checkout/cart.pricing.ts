import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { formatPrice } from "../../lib/currencies";
import { toCents } from "../../lib/money";
import { cartLines } from "../cart/cart.lines";
import { cartKey, type CartOwner } from "../cart/cart.service";
import { calculateTotals, taxOf } from "../commerce/pricing.service";
import type { OrderSnapshot } from "../commerce/order.service";
import { discountService, type ResolvedDiscount } from "../discounts/discount.service";
import { areasFor, deliveryCost } from "../shipping/delivery";
import { shippingService } from "../shipping/shipping.service";

export interface CartPricingInput {
  discountCode?: string;
  shippingZoneId?: string;
  /** Where it goes. Without it (the shopper has not typed one yet) the total is before delivery. */
  city?: string;
}

/**
 * Prices the shopper's cart from the live catalog and the store's settings: the one calculation behind the
 * quote on the checkout page, a card payment, and an order paid any other way, so the total a shopper sees
 * is the total they are charged.
 *
 * `placing` is for the real thing: the address must be one the shop delivers to, by an area that covers it.
 * A preview instead falls back to the first area that does.
 */
export async function priceCart(storeId: string, owner: CartOwner, input: CartPricingInput, placing = false) {
  const key = cartKey(storeId, owner);
  const [lines, tenant, areas] = await Promise.all([cartLines(storeId, key), prisma.tenant.findUnique({ where: { id: storeId } }), shippingService.list(storeId)]);
  if (!tenant) throw Errors.notFound("Store");
  if (placing && !tenant.isOpen) throw Errors.conflict("This shop is closed right now, so it cannot take your order.");

  // One code per order, checked against the cart's subtotal (before discount, tax and delivery).
  const subtotalCents = lines.reduce((sum, l) => sum + toCents(l.unitPrice) * l.quantity, 0);
  const discount: ResolvedDiscount | null = input.discountCode
    ? await discountService.resolve(prisma, storeId, input.discountCode, subtotalCents, { excludeCartKey: key })
    : null;

  const priced = { lines, discount: discount ? { type: discount.type, value: discount.value } : null, ...taxOf(tenant) };
  const beforeDelivery = calculateTotals(priced);
  const goods = Number(beforeDelivery.subtotal) - Number(beforeDelivery.discountAmount);

  const offered = input.city === undefined ? areas : areasFor(areas, input.city);
  const options = offered.map((a) => ({ id: a.id, name: a.name, amount: deliveryCost(a, goods), rateAmount: a.rateAmount, freeAbove: a.freeAbove, minDays: a.minDays, maxDays: a.maxDays }));
  let chosen = options.find((o) => o.id === input.shippingZoneId);
  if (!chosen && input.shippingZoneId && !areas.some((a) => a.id === input.shippingZoneId)) throw Errors.notFound("Shipping zone");
  if (!chosen && areas.length > 0) {
    if (placing && options.length === 0) throw Errors.validation(`This shop does not deliver to ${input.city}`);
    // Never another price than the one the shopper was shown.
    if (placing && (options.length > 1 || input.shippingZoneId)) throw Errors.validation("Choose a delivery option");
    if (placing || input.city !== undefined) chosen = options[0];
  }

  const snapshot: OrderSnapshot = {
    lines,
    totals: calculateTotals({ ...priced, shippingAmount: chosen?.amount }),
    ...(chosen ? { shipping: { name: chosen.name, amount: chosen.amount, minDays: chosen.minDays, maxDays: chosen.maxDays } } : {}),
  };
  return { key, tenant, snapshot, discount, subtotalCents, options, chosen: chosen ?? null, delivers: areas.length === 0 || options.length > 0 };
}

/** Refuses an order whose total is no longer the one on the shopper's screen (a price or a delivery cost changed meanwhile). */
export function assertExpectedTotal(expected: number | undefined, totalCents: number, currency: string) {
  if (expected !== undefined && toCents(expected) !== totalCents) {
    throw Errors.conflict(`The total has changed to ${formatPrice(totalCents / 100, currency)}. Check your order and try again.`);
  }
}
