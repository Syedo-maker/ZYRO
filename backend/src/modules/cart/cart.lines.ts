import { Types } from "mongoose";
import { prisma } from "../../lib/prisma";
import { getRedis } from "../../lib/redis";
import { Errors } from "../../errors/AppError";
import { FOR_SALE, Product, sellableOf, type Sellable } from "../../models/Product.model";
import type { PricedLine } from "../commerce/order.service";
import { inventoryService } from "../inventory/inventory.service";

/**
 * How a cart names a line: the product's id, or "product:variant" for a product with options. Also the
 * line's id in the API.
 */
export const lineKey = (i: { productId: string; variantId?: string | null }) => (i.variantId && i.variantId !== i.productId ? `${i.productId}:${i.variantId}` : i.productId);

const parseKey = (key: string) => {
  const [productId, variantId] = key.split(":");
  return { productId, variantId };
};

/** What each key buys now. A key whose product or variant is gone, or not for sale, is absent. */
export async function sellablesFor(storeId: string, keys: string[]): Promise<Map<string, Sellable>> {
  const ids = [...new Set(keys.map((k) => parseKey(k).productId))].filter((id) => Types.ObjectId.isValid(id));
  const docs = ids.length ? await Product.find({ storeId, _id: { $in: ids }, ...FOR_SALE }) : [];
  const byId = new Map(docs.map((d) => [d._id.toString(), d]));
  const out = new Map<string, Sellable>();
  for (const key of keys) {
    const { productId, variantId } = parseKey(key);
    const doc = byId.get(productId);
    const sold = doc && sellableOf(doc, variantId);
    if (sold) out.set(key, sold);
  }
  return out;
}

/** The cart as order lines at today's prices, or a refusal a shopper can act on. Every way to pay starts here. */
export async function cartLines(storeId: string, key: string): Promise<PricedLine[]> {
  const entries = Object.entries(await getRedis().hgetall(key));
  if (entries.length === 0) throw Errors.validation("Your cart is empty");
  const sold = await sellablesFor(storeId, entries.map(([k]) => k));
  if (entries.some(([k]) => !sold.has(k))) throw Errors.validation("Some items in your cart are no longer available; please review your cart");

  const locationId = await inventoryService.getDefaultLocationId(prisma, storeId);
  const stock = await inventoryService.getVariantTotals(prisma, storeId, [...sold.values()].map((s) => s.variantId), locationId);
  return entries.map(([k, qty]) => {
    const s = sold.get(k)!;
    const quantity = Number(qty);
    if ((stock.get(s.variantId) ?? 0) < quantity) throw Errors.insufficientStock(`Not enough stock for "${s.title}"`);
    return { ...pricedLine(s), quantity };
  });
}

/** The parts of an order line that come from the catalogue. */
export const pricedLine = (s: Sellable): Omit<PricedLine, "quantity"> => ({
  productId: s.productId,
  variantId: s.variantId,
  variantTitle: s.variantTitle,
  title: s.title,
  unitPrice: s.unitPrice,
  unitMrp: s.unitMrp,
  unitCost: s.unitCost,
  taxable: s.taxable,
});
