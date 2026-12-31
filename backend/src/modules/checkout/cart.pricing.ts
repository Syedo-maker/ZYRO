import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { formatPrice } from "../../lib/currencies";
import { toCents } from "../../lib/money";
import { cartLines } from "../cart/cart.lines";
import { cartKey, type CartOwner } from "../cart/cart.service";
import { calculateTotals, taxOf, type TaxRule } from "../commerce/pricing.service";
import type { OrderSnapshot, PricedLine } from "../commerce/order.service";
import { amountOff, discountService, type ResolvedDiscount } from "../discounts/discount.service";
import { areasFor, deliveryCost, type DeliveryArea } from "../shipping/delivery";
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

  // One discount per order, checked against the cart's subtotal (before discount, tax and delivery).
  const subtotalCents = lines.reduce((sum, l) => sum + toCents(l.unitPrice) * l.quantity, 0);
  const typed = input.discountCode
    ? await discountService.resolve(prisma, storeId, input.discountCode, subtotalCents, { excludeCartKey: key, lines })
    : null;
  const automatic = await discountService.automatic(prisma, storeId, lines, subtotalCents);

  const offered = input.city === undefined ? areas : areasFor(areas, input.city);
  const priced = (d: ResolvedDiscount | null) => priceWith(d, { lines, tax: taxOf(tenant), areas, offered, input, placing, subtotalCents });
  let discount = typed;
  let best = priced(typed);
  // Free delivery is worth nothing until the city is known, so there is nothing to compare it with yet.
  const waits = (d: ResolvedDiscount | null) => Boolean(d?.freeShipping) && !best.chosen && areas.length > 0;
  for (const a of waits(typed) ? [] : automatic) {
    const other = priced(a);
    if (other.snapshot.totals.totalCents < best.snapshot.totals.totalCents || (!discount && waits(a))) {
      best = other;
      discount = a;
    }
  }
  if (typed && discount !== typed) throw Errors.discountInvalid(`${discount!.code} already takes off more than this code.`);
  return { key, tenant, ...best, discount, subtotalCents, delivers: areas.length === 0 || best.options.length > 0 };
}

/** The cart with one discount, or none: what delivery then costs, and what it all comes to. */
function priceWith(
  discount: ResolvedDiscount | null,
  { lines, tax, areas, offered, input, placing, subtotalCents }: { lines: PricedLine[]; tax: TaxRule; areas: DeliveryArea[]; offered: DeliveryArea[]; input: CartPricingInput; placing: boolean; subtotalCents: number }
) {
  const goods = (subtotalCents - (discount?.discountCents ?? 0)) / 100;
  const cost = (a: DeliveryArea) => (discount?.freeShipping ? 0 : deliveryCost(a, goods));
  const options = offered.map((a) => ({ id: a.id, name: a.name, amount: cost(a), rateAmount: a.rateAmount, freeAbove: a.freeAbove, minDays: a.minDays, maxDays: a.maxDays }));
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
    totals: calculateTotals({ lines, discount: amountOff(discount), ...tax, shippingAmount: chosen?.amount }),
    ...(chosen ? { shipping: { name: chosen.name, amount: chosen.amount, minDays: chosen.minDays, maxDays: chosen.maxDays } } : {}),
  };
  return { snapshot, options, chosen: chosen ?? null };
}

/** Refuses an order whose total is no longer the one on the shopper's screen (a price or a delivery cost changed meanwhile). */
export function assertExpectedTotal(expected: number | undefined, totalCents: number, currency: string) {
  if (expected !== undefined && toCents(expected) !== totalCents) {
    throw Errors.conflict(`The total has changed to ${formatPrice(totalCents / 100, currency)}. Check your order and try again.`);
  }
}
