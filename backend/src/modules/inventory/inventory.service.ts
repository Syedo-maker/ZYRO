import { prisma, PrismaTx } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";

type Db = PrismaTx | typeof prisma;

export interface StockItem {
  productId: string;
  /** Product.variants._id, or the product's own id when it has no options. */
  variantId: string;
  quantity: number;
}

/** Why a person changed a count by hand. Kept as text, so a new reason needs no migration. */
export const STOCK_REASONS = ["count", "received", "damaged", "lost", "given_away", "transfer", "product_edit", "import", "options_changed", "offline_sale", "other"] as const;
export type StockReason = (typeof STOCK_REASONS)[number];

/** One line a variant, in the order rows are locked. */
function mergedByVariant(items: StockItem[]): StockItem[] {
  const by = new Map<string, StockItem>();
  for (const i of items) by.set(i.variantId, { ...i, quantity: (by.get(i.variantId)?.quantity ?? 0) + i.quantity });
  return [...by.values()].sort((a, b) => (a.variantId < b.variantId ? -1 : 1));
}

/**
 * The only code that changes stock. Both sales channels (online checkout, POS) go through
 * here, and every change writes a StockMovement row, so InventoryLevel.quantity is always
 * explainable from the ledger.
 */
export const inventoryService = {
  async getDefaultLocationId(db: Db, tenantId: string): Promise<string> {
    const location = await db.location.findFirst({ where: { tenantId, isDefault: true } });
    if (!location) throw Errors.notFound("Default location");
    return location.id;
  },

  /** Creates the tenant's default location. Called once, from registration. */
  async createDefaultLocation(db: Db, tenantId: string): Promise<string> {
    const location = await db.location.create({
      data: { tenantId, name: "Main Store", isDefault: true },
    });
    return location.id;
  },

  /**
   * On-hand per product across all of the tenant's locations, or at one location when
   * `locationId` is given (what an online order can actually be fulfilled from). Missing = 0.
   */
  async getTotals(
    db: Db,
    tenantId: string,
    productIds: string[],
    locationId?: string
  ): Promise<Map<string, number>> {
    const totals = new Map<string, number>(productIds.map((id) => [id, 0]));
    if (productIds.length === 0) return totals;
    const rows = await db.inventoryLevel.groupBy({
      by: ["productId"],
      where: { tenantId, productId: { in: productIds }, ...(locationId ? { locationId } : {}) },
      _sum: { quantity: true },
    });
    for (const row of rows) totals.set(row.productId, row._sum.quantity ?? 0);
    return totals;
  },

  /** The same per variant. */
  async getVariantTotals(db: Db, tenantId: string, variantIds: string[], locationId?: string): Promise<Map<string, number>> {
    const totals = new Map<string, number>(variantIds.map((id) => [id, 0]));
    if (variantIds.length === 0) return totals;
    const rows = await db.inventoryLevel.groupBy({
      by: ["variantId"],
      where: { tenantId, variantId: { in: variantIds }, ...(locationId ? { locationId } : {}) },
      _sum: { quantity: true },
    });
    for (const row of rows) totals.set(row.variantId, row._sum.quantity ?? 0);
    return totals;
  },

  /**
   * Sets the on-hand quantity at a location to an exact target (initial stock, a stock
   * count, a merchant edit). Records the difference as a movement. No-op if unchanged.
   */
  async setQuantity(
    tx: PrismaTx,
    args: {
      tenantId: string;
      locationId: string;
      productId: string;
      variantId: string;
      target: number;
      type: "INITIAL" | "ADJUSTMENT";
      reason?: StockReason;
      userId?: string;
      note?: string;
    }
  ): Promise<void> {
    const { tenantId, locationId, productId, variantId, target } = args;
    const existing = await tx.inventoryLevel.findFirst({ where: { tenantId, locationId, variantId } });
    if (!existing) await tx.inventoryLevel.create({ data: { tenantId, locationId, productId, variantId, quantity: target } });
    const before = existing?.quantity ?? 0;
    if (before === target) return;
    if (existing) {
      // Against the count just read, so a sale in between is never overwritten without a line in the history.
      const { count } = await tx.inventoryLevel.updateMany({ where: { tenantId, locationId, variantId, quantity: before }, data: { quantity: target } });
      if (count === 0) throw Errors.conflict("The stock changed while you were saving; try again");
    }
    await tx.stockMovement.create({
      data: {
        tenantId,
        locationId,
        productId,
        variantId,
        type: existing ? "ADJUSTMENT" : "INITIAL",
        quantityChange: target - before,
        quantityAfter: target,
        createdByUserId: args.userId,
        reason: args.reason,
        note: args.note,
      },
    });
  },

  /** Empties what is left of variants a product no longer has, so their units are not counted for ever. */
  async clearVariants(tx: PrismaTx, args: { tenantId: string; productId: string; keep: string[]; userId?: string }): Promise<void> {
    const { tenantId, productId } = args;
    const gone = await tx.inventoryLevel.findMany({ where: { tenantId, productId, variantId: { notIn: args.keep }, quantity: { not: 0 } } });
    for (const l of gone) {
      await this.setQuantity(tx, { tenantId, locationId: l.locationId, productId, variantId: l.variantId, target: 0, type: "ADJUSTMENT", reason: "options_changed", userId: args.userId });
    }
  },

  /** Adds or takes away units by hand: a delivery, a breakage, a move to another location. Never below zero. */
  async change(
    tx: PrismaTx,
    args: { tenantId: string; locationId: string; productId: string; variantId: string; by: number; type: "ADJUSTMENT" | "RESTOCK"; reason: StockReason; userId?: string; note?: string }
  ): Promise<number> {
    const { tenantId, locationId, productId, variantId, by } = args;
    const { count } = await tx.inventoryLevel.updateMany({
      where: { tenantId, locationId, variantId, ...(by < 0 ? { quantity: { gte: -by } } : {}) },
      data: { quantity: { increment: by } },
    });
    if (count === 0) {
      if (by < 0) throw Errors.insufficientStock("There is not that much in stock here");
      await tx.inventoryLevel.create({ data: { tenantId, locationId, productId, variantId, quantity: by } });
    }
    const level = await tx.inventoryLevel.findFirstOrThrow({ where: { tenantId, locationId, variantId } });
    await tx.stockMovement.create({
      data: { tenantId, locationId, productId, variantId, type: args.type, quantityChange: by, quantityAfter: level.quantity, createdByUserId: args.userId, reason: args.reason, note: args.note },
    });
    return level.quantity;
  },

  /**
   * Before recording goods that have already left the shop (a sale made while the register was offline): where
   * the count is lower than what was sold, it was wrong, so it is raised first, with a line that says why.
   */
  async cover(tx: PrismaTx, args: { tenantId: string; locationId: string; items: StockItem[]; userId?: string }): Promise<void> {
    const { tenantId, locationId, userId } = args;
    for (const { productId, variantId, quantity } of mergedByVariant(args.items)) {
      const [row] = await tx.$queryRaw<{ quantity: number }[]>`
        SELECT "quantity" FROM "InventoryLevel" WHERE "tenantId" = ${tenantId} AND "locationId" = ${locationId} AND "variantId" = ${variantId} FOR UPDATE`;
      const missing = quantity - (row?.quantity ?? 0);
      if (missing > 0) await this.change(tx, { tenantId, locationId, productId, variantId, by: missing, type: "ADJUSTMENT", reason: "offline_sale", userId });
    }
  },

  /** Puts returned or cancelled quantities back on the shelf, recorded as RETURN movements. */
  async restock(
    tx: PrismaTx,
    args: { tenantId: string; locationId: string; orderId: string; items: StockItem[]; userId?: string }
  ): Promise<void> {
    const { tenantId, locationId, orderId } = args;

    for (const { productId, variantId, quantity } of mergedByVariant(args.items)) {
      const { count } = await tx.inventoryLevel.updateMany({
        where: { tenantId, locationId, variantId },
        data: { quantity: { increment: quantity } },
      });
      if (count === 0) {
        await tx.inventoryLevel.create({ data: { tenantId, locationId, productId, variantId, quantity } });
      }
      const level = await tx.inventoryLevel.findFirst({ where: { tenantId, locationId, variantId } });
      await tx.stockMovement.create({
        data: {
          tenantId,
          locationId,
          productId,
          variantId,
          type: "RETURN",
          quantityChange: quantity,
          quantityAfter: level?.quantity ?? quantity,
          orderId,
          createdByUserId: args.userId,
        },
      });
    }
  },

  /**
   * Deducts sold quantities. The decrement is a single conditional UPDATE
   * (`quantity >= n`), so two sales racing for the last unit cannot both succeed:
   * whichever statement runs second matches zero rows and the whole transaction rolls back.
   * Items are processed in variantId order so concurrent multi-item sales lock rows in the
   * same order and cannot deadlock each other.
   */
  async deduct(
    tx: PrismaTx,
    args: { tenantId: string; locationId: string; orderId: string; items: StockItem[]; userId?: string }
  ): Promise<void> {
    const { tenantId, locationId, orderId } = args;
    for (const { productId, variantId, quantity } of mergedByVariant(args.items)) {
      const { count } = await tx.inventoryLevel.updateMany({
        where: { tenantId, locationId, variantId, quantity: { gte: quantity } },
        data: { quantity: { decrement: quantity } },
      });
      if (count === 0) {
        throw Errors.insufficientStock("Not enough stock");
      }

      const level = await tx.inventoryLevel.findFirst({ where: { tenantId, locationId, variantId } });
      await tx.stockMovement.create({
        data: {
          tenantId,
          locationId,
          productId,
          variantId,
          type: "SALE",
          quantityChange: -quantity,
          quantityAfter: level?.quantity ?? 0,
          orderId,
          createdByUserId: args.userId,
        },
      });
    }
  },
};
