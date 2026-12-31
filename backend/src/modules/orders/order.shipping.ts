import type { OrderFulfilment, ShipmentStatus } from "@prisma/client";
import { prisma, type PrismaTx } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { queueEmail } from "../messages/outbox.service";
import { recordEvent } from "./order.events";
import { assertNoOpenRefund, lockOrder } from "./order.lock";
import { SHIPMENT_TRANSITIONS } from "./order.rules";
import type { CreateShipmentInput, UpdateShipmentInput } from "./order.validation";

interface Line {
  id: string;
  quantity: number;
  returnedQuantity: number;
  cancelledQuantity: number;
}
interface Parcel {
  status: ShipmentStatus;
  items: { orderItemId: string; quantity: number }[];
}

const LEFT: ShipmentStatus[] = ["SHIPPED", "DELIVERED"];
const unitsIn = (parcels: Parcel[], itemId: string, statuses: ShipmentStatus[]) =>
  parcels.filter((p) => statuses.includes(p.status)).reduce((n, p) => n + p.items.filter((i) => i.orderItemId === itemId).reduce((s, i) => s + i.quantity, 0), 0);

/**
 * Where a line's units are. A unit is bought, then either taken off the order before it was sent
 * (`cancelledQuantity`), packed in a parcel that has not left, or sent. `returnedQuantity` counts every
 * unit refunded, sent or not.
 */
export function lineUnits(item: Line, parcels: Parcel[]) {
  const shipped = unitsIn(parcels, item.id, LEFT);
  const packed = unitsIn(parcels, item.id, ["PENDING"]);
  const unshipped = Math.max(0, item.quantity - item.cancelledQuantity - shipped);
  return {
    shipped,
    /** Not sent yet, packed or not. */
    unshipped,
    /** Not sent and in no parcel. */
    toPack: Math.max(0, unshipped - packed),
    /** Sent, and not refunded yet. */
    returnable: Math.max(0, shipped - (item.returnedQuantity - item.cancelledQuantity)),
  };
}

export function fulfilmentOf(items: Line[], parcels: Parcel[]): OrderFulfilment {
  let sent = 0;
  let left = 0;
  for (const item of items) {
    const u = lineUnits(item, parcels);
    sent += u.shipped;
    left += u.unshipped;
  }
  // Every unit was refunded before it left.
  if (sent === 0) return left === 0 ? "NOT_NEEDED" : "UNSHIPPED";
  if (left > 0) return "PARTIAL";
  return parcels.filter((p) => LEFT.includes(p.status)).every((p) => p.status === "DELIVERED") ? "DELIVERED" : "SHIPPED";
}

/**
 * Works the order's shipping state out again from its parcels. A paid order whose last unit has left
 * becomes FULFILLED; an unpaid cash order keeps waiting for its cash. Call with the order locked.
 */
export async function refreshFulfilment(tx: PrismaTx, tenantId: string, orderId: string): Promise<OrderFulfilment> {
  const [items, parcels] = await Promise.all([
    tx.orderItem.findMany({ where: { orderId } }),
    tx.shipment.findMany({ where: { tenantId, orderId }, include: { items: true } }),
  ]);
  const fulfilment = fulfilmentOf(items, parcels);
  await tx.order.updateMany({ where: { id: orderId, tenantId, channel: "ONLINE" }, data: { fulfilment } });
  if (fulfilment !== "UNSHIPPED" && fulfilment !== "PARTIAL") {
    await tx.order.updateMany({ where: { id: orderId, tenantId, status: "PAID" }, data: { status: "FULFILLED" } });
  }
  return fulfilment;
}

/** Takes units that will not be sent any more out of parcels that have not left. Call after `cancelledQuantity` changed. */
export async function trimUnsentParcels(tx: PrismaTx, tenantId: string, orderId: string): Promise<void> {
  const [items, parcels] = await Promise.all([
    tx.orderItem.findMany({ where: { orderId } }),
    tx.shipment.findMany({ where: { tenantId, orderId }, include: { items: true } }),
  ]);
  const waiting = parcels.filter((p) => p.status === "PENDING");
  for (const item of items) {
    let over = unitsIn(parcels, item.id, ["PENDING"]) - lineUnits(item, parcels).unshipped;
    for (const row of waiting.flatMap((p) => p.items).filter((i) => i.orderItemId === item.id)) {
      if (over <= 0) break;
      const take = Math.min(over, row.quantity);
      over -= take;
      if (take === row.quantity) await tx.shipmentItem.delete({ where: { id: row.id } });
      else await tx.shipmentItem.update({ where: { id: row.id }, data: { quantity: { decrement: take } } });
    }
  }
  await tx.shipment.updateMany({ where: { tenantId, orderId, status: "PENDING", items: { none: {} } }, data: { status: "CANCELLED" } });
}

async function readForShipping(tx: PrismaTx, tenantId: string, orderId: string) {
  await lockOrder(tx, tenantId, orderId);
  await assertNoOpenRefund(tx, orderId);
  return tx.order.findFirstOrThrow({
    where: { id: orderId, tenantId },
    include: { items: true, payments: true, shipments: { include: { items: true } } },
  });
}

type ShippingOrder = Awaited<ReturnType<typeof readForShipping>>;

function assertShippable(order: ShippingOrder) {
  if (order.channel !== "ONLINE") throw Errors.conflict("In-store (POS) orders are handed over at the counter and have no shipment");
  if (order.status === "PENDING" && !order.payments.some((p) => p.method === "COD" && p.status === "PENDING")) {
    throw Errors.conflict("This order is not paid yet. Check the transfer first.");
  }
  if (!["PAID", "PENDING", "FULFILLED"].includes(order.status)) throw Errors.conflict(`A ${order.status.toLowerCase()} order cannot be shipped`);
}

/** What the history and the emails say about a parcel. */
const parcelData = (order: ShippingOrder, s: { id: string; carrier: string | null; trackingNumber: string | null; items: { orderItemId: string; quantity: number }[] }) => ({
  shipmentId: s.id,
  carrier: s.carrier,
  trackingNumber: s.trackingNumber,
  items: s.items.map((i) => ({ title: order.items.find((x) => x.id === i.orderItemId)?.productTitleSnapshot ?? "", quantity: i.quantity })),
});

async function announce(tx: PrismaTx, order: ShippingOrder, shipmentId: string, kind: "shipped" | "delivered", fulfilment: OrderFulfilment, userId: string) {
  const s = await tx.shipment.findFirstOrThrow({ where: { id: shipmentId, tenantId: order.tenantId }, include: { items: true } });
  await recordEvent(tx, { tenantId: order.tenantId, orderId: order.id, type: kind, userId, data: parcelData(order, s) });
  await queueEmail(tx, { order, kind, dedupe: shipmentId, data: { shipmentId, partial: fulfilment === "PARTIAL" } });
}

export const shippingService = {
  /** Packs some or all of what is left (everything, when no items are named), and sends it unless told to wait. */
  async create(tenantId: string, orderId: string, userId: string, input: CreateShipmentInput): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const order = await readForShipping(tx, tenantId, orderId);
      assertShippable(order);

      const wanted = new Map<string, number>();
      if (input.items) for (const i of input.items) wanted.set(i.orderItemId, (wanted.get(i.orderItemId) ?? 0) + i.quantity);
      else for (const i of order.items) wanted.set(i.id, lineUnits(i, order.shipments).toPack);

      const items: { orderItemId: string; quantity: number }[] = [];
      for (const [orderItemId, quantity] of wanted) {
        const item = order.items.find((i) => i.id === orderItemId);
        if (!item) throw Errors.validation("One of the items is not part of this order");
        const left = lineUnits(item, order.shipments).toPack;
        if (quantity > left) {
          throw Errors.conflict(left === 0 ? `${item.productTitleSnapshot} has already been shipped` : `Only ${left} of ${item.productTitleSnapshot} can still be shipped`);
        }
        if (quantity > 0) items.push({ orderItemId, quantity });
      }
      if (items.length === 0) throw Errors.conflict("Everything in this order has already been shipped");

      const send = input.status === "SHIPPED";
      const shipment = await tx.shipment.create({
        data: {
          tenantId,
          orderId,
          carrier: input.carrier || null,
          trackingNumber: input.trackingNumber || null,
          status: input.status,
          shippedAt: send ? new Date() : null,
          items: { create: items },
        },
      });
      const fulfilment = await refreshFulfilment(tx, tenantId, orderId);
      if (send) await announce(tx, order, shipment.id, "shipped", fulfilment, userId);
    });
  },

  /** Changes a parcel's courier details, or moves it on: sent, delivered, or cancelled before it left. */
  async update(tenantId: string, orderId: string, shipmentId: string, userId: string, input: UpdateShipmentInput): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const order = await readForShipping(tx, tenantId, orderId);
      const current = order.shipments.find((s) => s.id === shipmentId);
      if (!current) throw Errors.notFound("Shipment");
      const next = input.status ?? current.status;
      const moves = next !== current.status;
      if (moves && !SHIPMENT_TRANSITIONS[current.status].includes(next)) {
        throw Errors.conflict(`A ${current.status.toLowerCase()} shipment cannot become ${next.toLowerCase()}`);
      }
      if (current.status === "CANCELLED") throw Errors.conflict("This shipment was cancelled");
      if (moves && next === "SHIPPED") assertShippable(order);

      const now = new Date();
      await tx.shipment.updateMany({
        where: { id: shipmentId, tenantId },
        data: {
          ...(input.carrier !== undefined ? { carrier: input.carrier || null } : {}),
          ...(input.trackingNumber !== undefined ? { trackingNumber: input.trackingNumber || null } : {}),
          status: next,
          ...(moves && next === "SHIPPED" ? { shippedAt: now } : {}),
          ...(moves && next === "DELIVERED" ? { deliveredAt: now } : {}),
        },
      });
      if (moves) {
        const fulfilment = await refreshFulfilment(tx, tenantId, orderId);
        if (next === "SHIPPED" || next === "DELIVERED") await announce(tx, order, shipmentId, next === "SHIPPED" ? "shipped" : "delivered", fulfilment, userId);
      } else {
        const changed = (input.carrier ?? current.carrier ?? "") !== (current.carrier ?? "") || (input.trackingNumber ?? current.trackingNumber ?? "") !== (current.trackingNumber ?? "");
        if (changed) {
          await recordEvent(tx, {
            tenantId,
            orderId,
            type: "shipment_changed",
            userId,
            data: { shipmentId, carrier: input.carrier ?? current.carrier, trackingNumber: input.trackingNumber ?? current.trackingNumber },
          });
        }
      }
    });
  },
};
