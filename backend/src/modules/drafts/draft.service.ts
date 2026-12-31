import { Prisma, type DraftOrder } from "@prisma/client";
import { Types } from "mongoose";
import { prisma } from "../../lib/prisma";
import { toCents } from "../../lib/money";
import { hasStorePermission } from "../../lib/permissions";
import { Errors } from "../../errors/AppError";
import { Product, priceOf } from "../../models/Product.model";
import { createOrder, priceFromCatalog, type CreateOrderInput, type ShippingAddress } from "../commerce/order.service";
import { calculateTotals } from "../commerce/pricing.service";
import { customerService } from "../customers/customer.service";
import { inventoryService } from "../inventory/inventory.service";
import { recordEvent } from "../orders/order.events";
import { uniqueTags } from "../orders/order.tags";
import type { DraftInput, PlaceDraftInput } from "./draft.routes";

type Items = { productId: string; quantity: number }[];

/** One line per product, however often it was added. */
const merged = (items: Items): Items => {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.productId, (by.get(i.productId) ?? 0) + i.quantity);
  return [...by].map(([productId, quantity]) => ({ productId, quantity }));
};

const toRow = (input: DraftInput) => ({
  customerId: input.customerId ?? null,
  name: input.name || null,
  email: input.email || null,
  phone: input.phone || null,
  address: (input.address as Prisma.InputJsonValue | null | undefined) ?? Prisma.DbNull,
  items: merged(input.items) as unknown as Prisma.InputJsonValue,
  shippingAmount: input.shippingAmount.toFixed(2),
  discountAmount: input.discountAmount.toFixed(2),
  discountReason: input.discountReason || null,
  note: input.note || null,
  tags: uniqueTags(input.tags),
});

/** The draft as it would be sold now: prices and stock are read live, because a draft reserves neither. */
async function present(tenantId: string, d: DraftOrder) {
  const items = d.items as unknown as Items;
  const ids = items.map((i) => i.productId).filter((id) => Types.ObjectId.isValid(id));
  const [products, tenant, locationId] = await Promise.all([
    Product.find({ storeId: tenantId, _id: { $in: ids } }),
    prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { currency: true, taxRate: true } }),
    inventoryService.getDefaultLocationId(prisma, tenantId),
  ]);
  const stock = await inventoryService.getTotals(prisma, tenantId, ids, locationId);
  const lines = items.map((i) => {
    const p = products.find((x) => x._id.toString() === i.productId);
    return { ...i, title: p?.title ?? null, image: p?.images?.[0] ?? null, unitPrice: p ? priceOf(p).sale : 0, taxable: p?.taxable !== false, stock: stock.get(i.productId) ?? 0, available: !!p };
  });
  const totals = calculateTotals({
    lines,
    discount: Number(d.discountAmount) > 0 ? { type: "FIXED", value: Number(d.discountAmount) } : null,
    shippingAmount: Number(d.shippingAmount),
    taxRatePercent: Number(tenant.taxRate.toString()),
  });
  return {
    id: d.id,
    status: d.status.toLowerCase(),
    orderId: d.orderId,
    customerId: d.customerId,
    name: d.name,
    email: d.email,
    phone: d.phone,
    address: d.address,
    items: lines.map(({ taxable: _t, ...l }, i) => (void _t, { ...l, lineTotal: Number(totals.lineTotals[i]) })),
    shippingAmount: Number(d.shippingAmount),
    discountAmount: Number(d.discountAmount),
    discountReason: d.discountReason,
    note: d.note,
    tags: d.tags,
    subtotal: Number(totals.subtotal),
    taxAmount: Number(totals.taxAmount),
    total: Number(totals.total),
    currency: tenant.currency,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

const PAYMENT: Record<PlaceDraftInput["payment"], { method: "COD" | "BANK_TRANSFER" | "CASH" | "OTHER"; paid: boolean }> = {
  cod: { method: "COD", paid: false },
  bank_transfer: { method: "BANK_TRANSFER", paid: false },
  paid_cash: { method: "CASH", paid: true },
  paid_other: { method: "OTHER", paid: true },
};

export const draftService = {
  async list(tenantId: string, q: { limit: number; offset: number }) {
    const where = { tenantId, status: "OPEN" as const };
    const [rows, total] = await Promise.all([
      prisma.draftOrder.findMany({ where, orderBy: { updatedAt: "desc" }, skip: q.offset, take: q.limit }),
      prisma.draftOrder.count({ where }),
    ]);
    return { data: await Promise.all(rows.map((d) => present(tenantId, d))), pagination: { total, limit: q.limit, offset: q.offset } };
  },

  async find(tenantId: string, id: string): Promise<DraftOrder> {
    const draft = await prisma.draftOrder.findFirst({ where: { id, tenantId } });
    if (!draft) throw Errors.notFound("Draft order");
    return draft;
  },

  async get(tenantId: string, id: string) {
    return present(tenantId, await this.find(tenantId, id));
  },

  async checkCustomer(tenantId: string, customerId: string | null | undefined) {
    if (customerId && !(await prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } }))) throw Errors.notFound("Customer");
  },

  async create(tenantId: string, userId: string, input: DraftInput) {
    await this.checkCustomer(tenantId, input.customerId);
    return present(tenantId, await prisma.draftOrder.create({ data: { ...toRow(input), tenantId, createdByUserId: userId } }));
  },

  async update(tenantId: string, id: string, input: DraftInput) {
    await this.find(tenantId, id);
    await this.checkCustomer(tenantId, input.customerId);
    const { count } = await prisma.draftOrder.updateMany({ where: { id, tenantId, status: "OPEN" }, data: toRow(input) });
    if (count === 0) throw Errors.conflict("This draft has already become an order");
    return this.get(tenantId, id);
  },

  async remove(tenantId: string, id: string): Promise<void> {
    await this.find(tenantId, id);
    const { count } = await prisma.draftOrder.deleteMany({ where: { id, tenantId, status: "OPEN" } });
    if (count === 0) throw Errors.conflict("This draft has already become an order");
  },

  /** Turns the draft into a real order at today's prices. Claimed and written in one transaction, so a double click makes one order. */
  async place(tenantId: string, id: string, userId: string, input: PlaceDraftInput) {
    const draft = await this.find(tenantId, id);
    if (draft.status !== "OPEN") throw Errors.conflict("This draft has already become an order");
    const pay = PAYMENT[input.payment];
    const address = draft.address as Partial<ShippingAddress> | null;
    if (!draft.name && !draft.customerId) throw Errors.validation("Add the customer's name");
    if (pay.method === "COD" && !(address?.line1 && address.city && draft.phone)) {
      throw Errors.validation("Cash on delivery needs a phone number, a street address and a city");
    }

    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { taxRate: true, posMaxDiscountPercent: true } });
    const discount = Number(draft.discountAmount) > 0 ? { type: "FIXED" as const, value: Number(draft.discountAmount) } : null;
    const snapshot = await priceFromCatalog(
      { tenantId, items: draft.items as unknown as Items, discount, shippingAmount: Number(draft.shippingAmount) },
      Number(tenant.taxRate.toString())
    );
    // The same limit as a cashier's discount at the register.
    const limitCents = Math.round((toCents(snapshot.totals.subtotal) * Math.round(Number(tenant.posMaxDiscountPercent) * 100)) / 10000);
    if (discount && toCents(snapshot.totals.discountAmount) > limitCents && !(await hasStorePermission(userId, tenantId, "DISCOUNTS_WRITE"))) {
      throw Errors.forbidden(`You can give up to ${Number(tenant.posMaxDiscountPercent)}% off. Ask the owner, or someone with the Discounts permission.`);
    }

    const order = await prisma.$transaction(async (tx) => {
      const claim = await tx.draftOrder.updateMany({ where: { id, tenantId, status: "OPEN", updatedAt: draft.updatedAt }, data: { status: "PLACED" } });
      if (claim.count === 0) throw Errors.conflict("This draft changed while you were placing it; reload and try again");
      const customerId =
        draft.customerId ?? (await customerService.findOrCreate(tx, { tenantId, email: draft.email ?? undefined, name: draft.name ?? undefined, phone: draft.phone ?? undefined }));
      const args: CreateOrderInput = {
        tenantId,
        channel: "ONLINE",
        customerId,
        guestEmail: draft.email ?? undefined,
        shipping: address?.line1
          ? {
              name: draft.name,
              address: { line1: address.line1, line2: address.line2 ?? null, city: address.city ?? null, state: address.state ?? null, postalCode: address.postalCode ?? null, country: address.country ?? null, phone: draft.phone },
            }
          : undefined,
        snapshot,
        discountReason: draft.discountReason ?? undefined,
        status: pay.paid ? "PAID" : "PENDING",
        payments: [{ method: pay.method, amount: snapshot.totals.totalCents / 100, status: pay.paid ? "SUCCEEDED" : "PENDING" }],
        tags: draft.tags,
        placedByUserId: userId,
      };
      const created = await createOrder(args, tx);
      if (draft.note) await recordEvent(tx, { tenantId, orderId: created.id, type: "note", userId, message: draft.note });
      await tx.draftOrder.updateMany({ where: { id, tenantId }, data: { orderId: created.id } });
      return created;
    });
    return { orderId: order.id, orderNumber: order.orderNumber };
  },
};
