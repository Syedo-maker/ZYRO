import type { Prisma } from "@prisma/client";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { Product, sellableOf, sellablesOf } from "../../models/Product.model";
import { inventoryService, type StockReason } from "./inventory.service";
import type { AdjustInput, HistoryQuery, StockQuery, TransferInput } from "./stock.routes";

export const MAX_LOCATIONS = 20;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function locationOf(tenantId: string, id?: string) {
  const location = await prisma.location.findFirst({ where: { tenantId, ...(id ? { id } : { isDefault: true }) } });
  if (!location) throw Errors.notFound("Location");
  return location;
}

/** The products named, each checked to be this store's and to have that variant. */
async function itemsOf(tenantId: string, items: { productId: string; variantId?: string | null }[]) {
  const ids = [...new Set(items.map((i) => i.productId))].filter((id) => Types.ObjectId.isValid(id));
  const docs = new Map((await Product.find({ storeId: tenantId, _id: { $in: ids } })).map((d) => [d._id.toString(), d]));
  return items.map((i) => {
    const doc = docs.get(i.productId);
    if (!doc) throw Errors.notFound("Product");
    const sold = sellableOf(doc, i.variantId);
    if (!sold) throw Errors.validation(`Choose an option of ${doc.title}`);
    return sold;
  });
}

export const stockService = {
  /**
   * Everything the shop sells with its count at one location, one line an option. The names are in MongoDB
   * and the counts in Postgres, so the two are joined here; a plan's product limit keeps that small.
   */
  async list(tenantId: string, q: StockQuery) {
    const location = await locationOf(tenantId, q.location);
    const text = q.q ? new RegExp(escapeRegex(q.q), "i") : null;
    const docs = await Product.find({ storeId: tenantId, status: { $ne: "archived" }, ...(text ? { $or: [{ title: text }, { sku: text }, { "variants.sku": text }, { "variants.values": text }] } : {}) })
      .collation({ locale: "en", strength: 2 })
      .sort({ title: 1, _id: 1 })
      .select("title taxable images sku variants actualPrice discountType discountValue salePrice price discountPrice");
    const all = docs.flatMap((d) => sellablesOf(d).map((s) => ({ ...s, productTitle: d.title })));
    const levels = new Map((await prisma.inventoryLevel.findMany({ where: { tenantId, locationId: location.id } })).map((l) => [l.variantId, l]));

    const rows = all.map((s) => {
      const level = levels.get(s.variantId);
      const quantity = level?.quantity ?? 0;
      const lowAt = level?.lowStockThreshold ?? null;
      return {
        productId: s.productId,
        variantId: s.variantId,
        title: s.productTitle,
        variantTitle: s.variantTitle,
        sku: s.sku,
        image: s.image,
        quantity,
        /** The count at which it is called low; null means the usual one. */
        lowAt,
        state: quantity <= 0 ? ("out" as const) : quantity <= (lowAt ?? env.insights.lowStockFallbackThreshold) ? ("low" as const) : ("ok" as const),
      };
    });
    const counts = { all: rows.length, low: rows.filter((r) => r.state === "low").length, out: rows.filter((r) => r.state === "out").length };
    const shown = q.state ? rows.filter((r) => r.state === q.state) : rows;
    return {
      location: { id: location.id, name: location.name },
      usualLowAt: env.insights.lowStockFallbackThreshold,
      counts,
      data: shown.slice(q.offset, q.offset + q.limit),
      pagination: { total: shown.length, limit: q.limit, offset: q.offset },
    };
  },

  /** Changes counts by hand, all of them or none. */
  async adjust(tenantId: string, userId: string, input: AdjustInput) {
    const location = await locationOf(tenantId, input.locationId);
    const items = await itemsOf(tenantId, input.items);
    await prisma.$transaction(async (tx) => {
      for (const [i, item] of items.entries()) {
        const { set, by } = input.items[i];
        const args = { tenantId, locationId: location.id, productId: item.productId, variantId: item.variantId, userId, note: input.note || undefined, reason: input.reason as StockReason };
        if (set !== undefined) await inventoryService.setQuantity(tx, { ...args, target: set, type: "ADJUSTMENT" });
        else await inventoryService.change(tx, { ...args, by: by!, type: input.reason === "received" ? "RESTOCK" : "ADJUSTMENT" });
      }
    });
    const now = await inventoryService.getVariantTotals(prisma, tenantId, items.map((i) => i.variantId), location.id);
    return { data: items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: now.get(i.variantId) ?? 0 })) };
  },

  /** Moves units from one location to another. */
  async transfer(tenantId: string, userId: string, input: TransferInput): Promise<void> {
    if (input.fromLocationId === input.toLocationId) throw Errors.validation("Choose two different locations");
    const [from, to] = await Promise.all([locationOf(tenantId, input.fromLocationId), locationOf(tenantId, input.toLocationId)]);
    const items = (await itemsOf(tenantId, input.items)).map((s, i) => ({ ...s, quantity: input.items[i].quantity }));
    // Rows are locked in one order whichever way the goods go, so two transfers cannot block each other.
    items.sort((a, b) => (a.variantId < b.variantId ? -1 : 1));
    await prisma.$transaction(async (tx) => {
      for (const s of items) {
        const args = { tenantId, productId: s.productId, variantId: s.variantId, type: "ADJUSTMENT" as const, reason: "transfer" as const, userId };
        await inventoryService.change(tx, { ...args, locationId: from.id, by: -s.quantity, note: `To ${to.name}` });
        await inventoryService.change(tx, { ...args, locationId: to.id, by: s.quantity, note: `From ${from.name}` });
      }
    });
  },

  async setLowAt(tenantId: string, input: { productId: string; variantId?: string | null; locationId?: string; lowAt: number | null }): Promise<void> {
    const location = await locationOf(tenantId, input.locationId);
    const [item] = await itemsOf(tenantId, [input]);
    const where = { tenantId, locationId: location.id, variantId: item.variantId };
    const { count } = await prisma.inventoryLevel.updateMany({ where, data: { lowStockThreshold: input.lowAt } });
    if (count === 0) await prisma.inventoryLevel.create({ data: { ...where, productId: item.productId, quantity: 0, lowStockThreshold: input.lowAt } });
  },

  /** What happened to the stock, newest first: of one option, or of everything. */
  async history(tenantId: string, q: HistoryQuery) {
    const where: Prisma.StockMovementWhereInput = { tenantId, ...(q.variantId ? { variantId: q.variantId } : q.productId ? { productId: q.productId } : {}), ...(q.location ? { locationId: q.location } : {}) };
    const [rows, total] = await Promise.all([
      prisma.stockMovement.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: q.offset, take: q.limit, include: { location: { select: { name: true } } } }),
      prisma.stockMovement.count({ where }),
    ]);
    const ids = <T,>(pick: (r: (typeof rows)[number]) => T | null) => [...new Set(rows.map(pick).filter((x): x is NonNullable<ReturnType<typeof pick>> => x !== null))];
    const [users, orders, products] = await Promise.all([
      prismaUnscoped.user.findMany({ where: { id: { in: ids((r) => r.createdByUserId) as string[] } }, select: { id: true, name: true, email: true } }),
      prisma.order.findMany({ where: { tenantId, id: { in: ids((r) => r.orderId) as string[] } }, select: { id: true, orderNumber: true, channel: true } }),
      Product.find({ storeId: tenantId, _id: { $in: (ids((r) => r.productId) as string[]).filter((id) => Types.ObjectId.isValid(id)) } }).select("title variants._id variants.values"),
    ]);
    const user = new Map(users.map((u) => [u.id, u.name || u.email]));
    const order = new Map(orders.map((o) => [o.id, o]));
    const product = new Map(products.map((p) => [p._id.toString(), p]));
    return {
      data: rows.map((r) => {
        const p = product.get(r.productId);
        const o = r.orderId ? order.get(r.orderId) : null;
        return {
          id: r.id,
          productId: r.productId,
          variantId: r.variantId,
          title: p?.title ?? null,
          variantTitle: p?.variants?.find((v) => v._id.toString() === r.variantId)?.values.join(", ") ?? null,
          type: r.type.toLowerCase(),
          reason: r.reason,
          note: r.note,
          change: r.quantityChange,
          after: r.quantityAfter,
          location: r.location.name,
          by: r.createdByUserId ? (user.get(r.createdByUserId) ?? null) : null,
          order: o ? { id: o.id, number: o.orderNumber } : null,
          createdAt: r.createdAt,
        };
      }),
      pagination: { total, limit: q.limit, offset: q.offset },
    };
  },
};

export const locationService = {
  async list(tenantId: string) {
    const [rows, units] = await Promise.all([
      prisma.location.findMany({ where: { tenantId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
      prisma.inventoryLevel.groupBy({ by: ["locationId"], where: { tenantId }, _sum: { quantity: true } }),
    ]);
    const total = new Map(units.map((u) => [u.locationId, u._sum.quantity ?? 0]));
    return rows.map((l) => ({ id: l.id, name: l.name, isDefault: l.isDefault, units: total.get(l.id) ?? 0 }));
  },

  async create(tenantId: string, name: string) {
    const existing = await prisma.location.findMany({ where: { tenantId }, select: { name: true } });
    if (existing.length >= MAX_LOCATIONS) throw Errors.conflict(`A store can have at most ${MAX_LOCATIONS} locations`);
    if (existing.some((l) => l.name.toLowerCase() === name.toLowerCase())) throw Errors.conflict(`You already have a location called ${name}`);
    const row = await prisma.location.create({ data: { tenantId, name } });
    return { id: row.id, name: row.name, isDefault: false, units: 0 };
  },

  /** Renames it, or makes it the one online orders and the register are served from. */
  async update(tenantId: string, id: string, input: { name?: string; isDefault?: true }) {
    const location = await locationOf(tenantId, id);
    if (input.name && (await prisma.location.findFirst({ where: { tenantId, id: { not: id }, name: { equals: input.name, mode: "insensitive" } } }))) throw Errors.conflict(`You already have a location called ${input.name}`);
    if (input.isDefault && !location.isDefault && (await prisma.posShift.findFirst({ where: { tenantId, status: "OPEN" } }))) {
      throw Errors.conflict("Close the open register first: it is selling from the current location");
    }
    await prisma.$transaction(async (tx) => {
      if (input.isDefault) await tx.location.updateMany({ where: { tenantId, isDefault: true }, data: { isDefault: false } });
      await tx.location.updateMany({ where: { tenantId, id }, data: { ...(input.name ? { name: input.name } : {}), ...(input.isDefault ? { isDefault: true } : {}) } });
    });
    return (await this.list(tenantId)).find((l) => l.id === id)!;
  },

  /** Only one that was never used: its history would go with it. */
  async remove(tenantId: string, id: string): Promise<void> {
    const location = await locationOf(tenantId, id);
    if (location.isDefault) throw Errors.conflict("Online orders are served from this location. Choose another for that first.");
    const [moved, order, shift] = await Promise.all([
      prisma.stockMovement.findFirst({ where: { tenantId, locationId: id }, select: { id: true } }),
      prisma.order.findFirst({ where: { tenantId, locationId: id }, select: { id: true } }),
      prisma.posShift.findFirst({ where: { tenantId, locationId: id }, select: { id: true } }),
    ]);
    if (moved || order || shift) throw Errors.conflict("This location has a history, so it cannot be deleted. Move its stock out and rename it instead.");
    await prisma.location.deleteMany({ where: { tenantId, id, isDefault: false } });
  },
};
