import { Prisma } from "@prisma/client";
import { prisma, type PrismaTx } from "../../lib/prisma";
import { hasStorePermission } from "../../lib/permissions";
import { AppError, Errors } from "../../errors/AppError";
import { inventoryService } from "../inventory/inventory.service";
import { queueEmail } from "../messages/outbox.service";
import { recordEvent } from "./order.events";
import { exportOrders } from "./order.export";
import { lockOrder } from "./order.lock";
import { orderDetailInclude, orderInclude, toOrderDetailView, toOrderView, toShopperOrderView } from "./order.presenter";
import { refundService } from "./order.refund";
import type { ManualTarget } from "./order.rules";
import { shippingService } from "./order.shipping";
import { uniqueTags } from "./order.tags";
import { VIEW_WHERE } from "./order.views";
import type { BulkInput, CreateShipmentInput, ListOrdersQuery, RefundInput, UpdateShipmentInput } from "./order.validation";

async function loadView(tenantId: string, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, tenantId }, include: orderDetailInclude });
  if (!order) throw Errors.notFound("Order");
  return toOrderDetailView(order);
}

/** Finds orders by number, name, email, phone or tracking number. Shared by the list and the shop-wide search. */
export function orderSearch(q: string): Prisma.OrderWhereInput {
  const text = { contains: q, mode: "insensitive" as const };
  const number = /^#?(\d{1,9})$/.exec(q)?.[1];
  const digits = q.replace(/\D/g, "");
  return {
    OR: [
      ...(number ? [{ orderNumber: Number(number) }] : []),
      { guestEmail: text },
      { shippingName: text },
      { customer: { is: { OR: [{ email: text }, { name: text }] } } },
      { shipments: { some: { trackingNumber: text } } },
      // A phone number however it was typed: its last digits, without the 0 or the country code.
      ...(digits.length >= 7 && digits.length <= 15 ? [{ customer: { is: { phoneKey: { contains: digits.slice(-10) } } } }] : []),
    ],
  };
}

function whereFor(tenantId: string, q: Omit<ListOrdersQuery, "limit" | "offset">): Prisma.OrderWhereInput {
  return {
    tenantId,
    ...(q.status ? { status: q.status } : {}),
    ...(q.channel ? { channel: q.channel } : {}),
    ...(q.tag ? { tags: { has: q.tag } } : {}),
    ...(q.customerId ? { customerId: q.customerId } : {}),
    ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    AND: [...(q.view ? [VIEW_WHERE[q.view]] : []), ...(q.q ? [orderSearch(q.q)] : [])],
  };
}

/**
 * Cancels an order nobody has paid for: the payment is closed so no cash or transfer can be taken for
 * it any more, a receipt still waiting is turned down, and the stock goes back on the shelf.
 */
async function cancelUnpaid(tenantId: string, orderId: string, userId: string) {
  await prisma.$transaction(async (tx: PrismaTx) => {
    await lockOrder(tx, tenantId, orderId);
    const order = await tx.order.findFirstOrThrow({ where: { id: orderId, tenantId }, include: { items: true, customer: true } });
    if (order.status !== "PENDING") throw Errors.conflict("The order changed while you were cancelling it; reload and try again");
    if (order.fulfilment !== "UNSHIPPED") {
      throw Errors.conflict("This parcel has already left. If the customer refuses it, record that on the Payments page.");
    }
    await tx.order.updateMany({ where: { id: orderId, tenantId }, data: { status: "CANCELLED" } });
    await tx.payment.updateMany({ where: { orderId, tenantId, status: "PENDING" }, data: { status: "FAILED" } });
    await tx.paymentProof.updateMany({
      where: { orderId, tenantId, status: "pending" },
      data: { status: "rejected", reviewedByUserId: userId, reviewedAt: new Date(), rejectionReason: "The order was cancelled." },
    });
    await tx.shipment.updateMany({ where: { orderId, tenantId, status: "PENDING" }, data: { status: "CANCELLED" } });
    await inventoryService.restock(tx, {
      tenantId,
      locationId: order.locationId ?? (await inventoryService.getDefaultLocationId(tx, tenantId)),
      orderId,
      items: order.items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity })),
      userId,
    });
    await recordEvent(tx, { tenantId, orderId, type: "cancelled", userId });
    await queueEmail(tx, { order, kind: "cancelled", dedupe: orderId });
  });
}

export const orderManagementService = {
  async list(tenantId: string, q: ListOrdersQuery) {
    const where = whereFor(tenantId, q);
    const [rows, total] = await Promise.all([
      prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: "desc" }, skip: q.offset, take: q.limit }),
      prisma.order.count({ where }),
    ]);
    return { data: rows.map(toOrderView), pagination: { total, limit: q.limit, offset: q.offset } };
  },

  export: (tenantId: string, q: ListOrdersQuery) => exportOrders(whereFor(tenantId, q)),

  /**
   * The merchant side (owner, or staff with orders_write) sees any order in the store.
   * Anyone else sees only orders placed by their own customer record; every other order
   * answers 404 rather than 403, so order ids cannot be probed.
   */
  async get(tenantId: string, orderId: string, userId: string) {
    if (await hasStorePermission(userId, tenantId, "ORDERS_WRITE")) return loadView(tenantId, orderId);
    const order = await prisma.order.findFirst({ where: { id: orderId, tenantId, customer: { is: { userId } } }, include: orderInclude });
    if (!order) throw Errors.notFound("Order");
    return toShopperOrderView(toOrderView(order));
  },

  /** A signed-in shopper's own orders at this store, newest first, without the store's internal fields. */
  async listMine(tenantId: string, userId: string, limit: number, offset: number) {
    const where: Prisma.OrderWhereInput = { tenantId, customer: { is: { userId } } };
    const [rows, total] = await Promise.all([
      prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: "desc" }, skip: offset, take: limit }),
      prisma.order.count({ where }),
    ]);
    return { data: rows.map((o) => toShopperOrderView(toOrderView(o))), pagination: { total, limit, offset } };
  },

  async updateStatus(tenantId: string, orderId: string, target: ManualTarget, userId: string) {
    const order = await prisma.order.findFirst({ where: { id: orderId, tenantId } });
    if (!order) throw Errors.notFound("Order");

    if (target === "FULFILLED") {
      if (order.status !== "PAID") throw Errors.conflict(`Only a paid order can be marked fulfilled (this one is ${order.status.toLowerCase()})`);
      await shippingService.create(tenantId, orderId, userId, { status: "SHIPPED" });
      return loadView(tenantId, orderId);
    }

    // CANCELLED
    if (order.status === "PENDING") {
      await cancelUnpaid(tenantId, orderId, userId);
      return loadView(tenantId, orderId);
    }
    if (order.status !== "PAID" || order.fulfilment !== "UNSHIPPED") {
      throw Errors.conflict(`Only an order that has not shipped can be cancelled (this one is ${order.status.toLowerCase()}); use a refund instead`);
    }
    if (!(await hasStorePermission(userId, tenantId, "REFUNDS"))) {
      throw Errors.forbidden("Cancelling a paid order refunds it and requires the REFUNDS permission");
    }
    await refundService.request(tenantId, orderId, userId, { restock: true }, { cancelsOrder: true });
    return loadView(tenantId, orderId);
  },

  async refund(tenantId: string, orderId: string, userId: string, input: RefundInput) {
    await refundService.request(tenantId, orderId, userId, input);
    return loadView(tenantId, orderId);
  },

  refundPreview: (tenantId: string, orderId: string, input: RefundInput) => refundService.preview(tenantId, orderId, input),

  async resumeRefund(tenantId: string, orderId: string) {
    await refundService.resume(tenantId, orderId);
    return loadView(tenantId, orderId);
  },

  async createShipment(tenantId: string, orderId: string, userId: string, input: CreateShipmentInput) {
    await shippingService.create(tenantId, orderId, userId, input);
    return loadView(tenantId, orderId);
  },

  async updateShipment(tenantId: string, orderId: string, shipmentId: string, userId: string, input: UpdateShipmentInput) {
    await shippingService.update(tenantId, orderId, shipmentId, userId, input);
    return loadView(tenantId, orderId);
  },

  async addNote(tenantId: string, orderId: string, userId: string, message: string) {
    await prisma.$transaction(async (tx) => {
      await lockOrder(tx, tenantId, orderId);
      await recordEvent(tx, { tenantId, orderId, type: "note", userId, message });
    });
    return loadView(tenantId, orderId);
  },

  async setTags(tenantId: string, orderId: string, tags: string[]) {
    const { count } = await prisma.order.updateMany({ where: { id: orderId, tenantId }, data: { tags: uniqueTags(tags) } });
    if (count === 0) throw Errors.notFound("Order");
    return loadView(tenantId, orderId);
  },

  /** The labels in use, most used first, for the filter and for suggestions. */
  async tags(tenantId: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ tag: string }[]>`
      SELECT t AS tag FROM "Order" o, unnest(o."tags") t WHERE o."tenantId" = ${tenantId} GROUP BY t ORDER BY count(*) DESC, t LIMIT 50`;
    return rows.map((r) => r.tag);
  },

  /**
   * One action on many orders. Each order stands on its own: one that cannot be shipped is reported
   * and the rest go through.
   */
  async bulk(tenantId: string, userId: string, input: BulkInput) {
    const ids = [...new Set(input.orderIds)];
    const found = new Map((await prisma.order.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, orderNumber: true, tags: true } })).map((o) => [o.id, o]));
    const failed: { orderId: string; orderNumber: number | null; reason: string }[] = [];
    let done = 0;
    for (const id of ids) {
      const order = found.get(id);
      try {
        if (!order) throw Errors.notFound("Order");
        if (input.action === "ship") await shippingService.create(tenantId, id, userId, { status: "SHIPPED" });
        else {
          await prisma.$transaction(async (tx) => {
            await lockOrder(tx, tenantId, id);
            const now = await tx.order.findFirstOrThrow({ where: { id, tenantId }, select: { tags: true } });
            const tags = input.action === "add_tag" ? uniqueTags([...now.tags, input.tag]) : now.tags.filter((t) => t.toLowerCase() !== input.tag.toLowerCase());
            if (tags.length > 20) throw Errors.conflict("An order can have at most 20 tags");
            await tx.order.updateMany({ where: { id, tenantId }, data: { tags } });
          });
        }
        done++;
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        failed.push({ orderId: id, orderNumber: order?.orderNumber ?? null, reason: err.detail ?? err.message });
      }
    }
    return { done, failed };
  },
};
