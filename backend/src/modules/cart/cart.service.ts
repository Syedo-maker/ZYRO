import { getRedis } from "../../lib/redis";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { inventoryService } from "../inventory/inventory.service";
import { lineKey, sellablesFor } from "./cart.lines";

/** Who a cart belongs to: a logged-in user, or an anonymous browser session. */
export interface CartOwner {
  kind: "user" | "guest";
  id: string;
}

export interface CartItemView {
  /** What updates and removals name it by (cart.lines.ts lineKey). */
  id: string;
  productId: string;
  variantId: string;
  /** The options chosen, "Red, L"; null for a product without any. `title` includes them. */
  variantTitle: string | null;
  title: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Units the store can currently ship online; the cart shows a warning when quantity exceeds it. */
  availableStock: number;
}

export interface CartView {
  items: CartItemView[];
  subtotal: number;
  currency: string;
}

/**
 * Carts live in Redis as one hash per store and shopper (field = the line, see lineKey,
 * value = quantity), expiring after CART_TTL_SECONDS of inactivity. Only ids and quantities are
 * stored: prices, titles and stock are looked up fresh on every read, so a cart can never
 * hold a stale or tampered price.
 */
export function cartKey(storeId: string, owner: CartOwner): string {
  return `cart:${storeId}:${owner.kind === "user" ? "u" : "g"}:${owner.id}`;
}

/** Units of a line the shop can send now; refuses a line that is not (or no longer) for sale. */
async function availableFor(storeId: string, line: string): Promise<number> {
  const sold = (await sellablesFor(storeId, [line])).get(line);
  if (!sold) throw Errors.notFound("Product");
  const locationId = await inventoryService.getDefaultLocationId(prisma, storeId);
  const totals = await inventoryService.getVariantTotals(prisma, storeId, [sold.variantId], locationId);
  return totals.get(sold.variantId) ?? 0;
}

async function touch(key: string) {
  await getRedis().expire(key, env.cartTtlSeconds);
}

export const cartService = {
  async get(storeId: string, owner: CartOwner): Promise<CartView> {
    const key = cartKey(storeId, owner);
    const raw = await getRedis().hgetall(key);
    const lines = Object.keys(raw);
    const tenant = await prisma.tenant.findUnique({ where: { id: storeId }, select: { currency: true } });
    if (!tenant) throw Errors.notFound("Store");
    if (lines.length === 0) return { items: [], subtotal: 0, currency: tenant.currency };

    const sold = await sellablesFor(storeId, lines);
    // Something deleted, or taken off sale, since it was added silently drops out of the cart.
    const gone = lines.filter((l) => !sold.has(l));
    if (gone.length > 0) await getRedis().hdel(key, ...gone);

    const locationId = await inventoryService.getDefaultLocationId(prisma, storeId);
    const stock = await inventoryService.getVariantTotals(prisma, storeId, [...sold.values()].map((s) => s.variantId), locationId);

    let subtotalCents = 0;
    const items: CartItemView[] = [];
    for (const [id, s] of sold) {
      const quantity = Number(raw[id]);
      const lineCents = Math.round(s.unitPrice * 100) * quantity;
      subtotalCents += lineCents;
      items.push({
        id,
        productId: s.productId,
        variantId: s.variantId,
        variantTitle: s.variantTitle,
        title: s.title,
        imageUrl: s.image,
        quantity,
        unitPrice: s.unitPrice,
        lineTotal: lineCents / 100,
        availableStock: stock.get(s.variantId) ?? 0,
      });
    }
    return { items, subtotal: subtotalCents / 100, currency: tenant.currency };
  },

  /** Adds to the existing quantity. Rejects if the total would exceed available stock. */
  async addItem(storeId: string, owner: CartOwner, item: { productId: string; variantId?: string }, quantity: number): Promise<CartView> {
    const line = lineKey(item);
    const available = await availableFor(storeId, line);
    const key = cartKey(storeId, owner);
    const current = Number((await getRedis().hget(key, line)) ?? 0);
    const wanted = current + quantity;
    if (wanted > available) {
      throw Errors.insufficientStock(`Only ${available} in stock; you already have ${current} in your cart`);
    }

    await getRedis().hset(key, line, wanted);
    await touch(key);
    return this.get(storeId, owner);
  },

  /** Sets an exact quantity. */
  async setQuantity(storeId: string, owner: CartOwner, line: string, quantity: number): Promise<CartView> {
    const key = cartKey(storeId, owner);
    if ((await getRedis().hexists(key, line)) === 0) throw Errors.notFound("Cart item");

    const available = await availableFor(storeId, line);
    if (quantity > available) {
      throw Errors.insufficientStock(`Only ${available} in stock`);
    }

    await getRedis().hset(key, line, quantity);
    await touch(key);
    return this.get(storeId, owner);
  },

  async removeItem(storeId: string, owner: CartOwner, line: string): Promise<CartView> {
    const key = cartKey(storeId, owner);
    await getRedis().hdel(key, line);
    return this.get(storeId, owner);
  },

  /**
   * Brings a browser's guest cart into the signed-in shopper's cart when they sign in, so
   * signing in mid-shopping (to leave a review, say) does not lose what they had chosen.
   * Quantities are added and held to what is in stock; products that no longer exist are
   * skipped. The guest cart is claimed with an atomic rename first, so two merges at once
   * (two tabs) cannot add it twice. Nothing to merge is fine and changes nothing.
   */
  async mergeGuestCart(storeId: string, user: CartOwner, guestId: string): Promise<CartView> {
    const redis = getRedis();
    const guestKey = cartKey(storeId, { kind: "guest", id: guestId });
    const claimed = `${guestKey}:merging:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    try {
      await redis.rename(guestKey, claimed);
    } catch {
      return this.get(storeId, user); // no guest cart (or another tab already took it)
    }

    const guestItems = await redis.hgetall(claimed);
    const userKey = cartKey(storeId, user);
    const sold = await sellablesFor(storeId, Object.keys(guestItems));
    for (const [line, qty] of Object.entries(guestItems)) {
      if (!sold.has(line)) continue;
      const have = Number((await redis.hget(userKey, line)) ?? 0);
      const wanted = Math.min(have + Number(qty), await availableFor(storeId, line));
      if (wanted > 0) await redis.hset(userKey, line, wanted);
    }
    await redis.del(claimed);
    await touch(userKey);
    return this.get(storeId, user);
  },

  async clear(key: string): Promise<void> {
    await getRedis().del(key);
  },
};
