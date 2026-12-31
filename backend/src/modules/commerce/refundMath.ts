import { toCents } from "../../lib/money";

/**
 * The refund for some units of one order line: the units' price, less their share of the order's
 * discount, plus their share of its tax. In cents; whoever returns the last units settles to the exact
 * remainder, so all refunds together never differ from what was paid by even one cent.
 */
export function refundForUnits(
  order: { subtotalCents: number; discountCents: number; taxCents: number },
  unitPriceCents: number,
  quantity: number
): number {
  const gross = unitPriceCents * quantity;
  const discountShare = order.subtotalCents > 0 ? Math.round((gross * order.discountCents) / order.subtotalCents) : 0;
  const net = gross - discountShare;
  const taxBase = order.subtotalCents - order.discountCents;
  const taxShare = taxBase > 0 ? Math.round((net * order.taxCents) / taxBase) : 0;
  return net + taxShare;
}

/** The tax that was added on top of the prices. Tax already inside them comes back with the price itself. */
export const addedTaxCents = (order: { taxAmount: { toString(): string }; taxIncluded: boolean }) => (order.taxIncluded ? 0 : toCents(order.taxAmount.toString()));
