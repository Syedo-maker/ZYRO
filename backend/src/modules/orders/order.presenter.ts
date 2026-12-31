import type { Prisma } from "@prisma/client";
import { toCents } from "../../lib/money";
import { toApi } from "./order.rules";
import { lineUnits } from "./order.shipping";

export const orderInclude = {
  items: { orderBy: { id: "asc" } },
  payments: true,
  refunds: { include: { attempt: { select: { items: true } } }, orderBy: { createdAt: "asc" } },
  refundAttempts: { where: { status: "OPEN" } },
  returns: { include: { items: true }, orderBy: { createdAt: "asc" } },
  shipments: { include: { items: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  customer: true,
  discountCode: true,
} satisfies Prisma.OrderInclude;

/** What the order's own page adds: its history, the emails it caused and any return requests. */
export const orderDetailInclude = {
  ...orderInclude,
  events: { include: { actor: { select: { name: true, email: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 },
  outboxEmails: { orderBy: { createdAt: "desc" }, take: 50 },
  returnRequests: { orderBy: { createdAt: "desc" } },
} satisfies Prisma.OrderInclude;
type OrderDetail = Prisma.OrderGetPayload<{ include: typeof orderDetailInclude }>;

export type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d.toString()));

/** What a shopper sees of their own order: the same view without the store's internal bookkeeping. */
export function toShopperOrderView(view: ReturnType<typeof toOrderView>) {
  const { cashierUserId: _c, shiftId: _s, locationId: _l, customerId: _cu, discountReason: _d, tags: _t, refundInProgress: _r, ...rest } = view;
  void _c; void _s; void _l; void _cu; void _d; void _t; void _r;
  return { ...rest, returns: rest.returns.map(({ createdByUserId: _u, ...r }) => (void _u, r)) };
}

/** Whether the money is in, apart from the order's own status, which also says how it ended. */
export function paymentStateOf(o: { payments: { status: string; amount: unknown }[]; refunds: { amount: unknown }[]; returns: { amount: unknown }[] }) {
  const cents = (v: unknown) => toCents(v as string);
  const paid = o.payments.filter((p) => p.status === "SUCCEEDED" || p.status === "REFUNDED").reduce((s, p) => s + cents(p.amount), 0);
  const refunded = [...o.refunds, ...o.returns].reduce((s, r) => s + cents(r.amount), 0);
  const state = paid === 0 ? (o.payments.some((p) => p.status === "PENDING") ? "unpaid" : "none") : refunded === 0 ? "paid" : refunded < paid ? "partially_refunded" : "refunded";
  return { state: state as "unpaid" | "none" | "paid" | "partially_refunded" | "refunded", paidAmount: paid / 100, refundedAmount: refunded / 100 };
}

/**
 * What an order's lines saved on the products' own discounts at the time of sale: each line's
 * discount per unit times the units bought, in hundredths so it adds up. For a receipt's "you saved".
 */
export function savingsOf(items: { unitDiscountSnapshot: Prisma.Decimal | string; quantity: number }[]): number {
  return items.reduce((s, i) => s + Math.round(Number(i.unitDiscountSnapshot.toString()) * 100) * i.quantity, 0) / 100;
}

/** The Order shape in openapi.yaml: numbers for money, lowercase enums. */
export function toOrderView(o: OrderWithRelations) {
  const titleOf = (orderItemId: string) => o.items.find((i) => i.id === orderItemId)?.productTitleSnapshot ?? "";
  const payment = paymentStateOf(o);
  const open = o.refundAttempts[0];
  return {
    id: o.id,
    storeId: o.tenantId,
    orderNumber: o.orderNumber,
    channel: toApi(o.channel),
    status: toApi(o.status),
    paymentStatus: payment.state,
    paidAmount: payment.paidAmount,
    refundedAmount: payment.refundedAmount,
    /** Whether the goods have left. */
    fulfilment: toApi(o.fulfilment),
    tags: o.tags,
    /** Opens the public tracking page (/track/<token>), so it is only given to people who may see the order. */
    trackingToken: o.trackingToken,
    locationId: o.locationId,
    cashierUserId: o.cashierUserId,
    shiftId: o.shiftId,
    discountReason: o.discountReason,
    /** The code the shopper used, when the order was placed with one. */
    discountCode: o.discountCode?.code ?? null,
    customerId: o.customerId,
    customer: o.customer ? { name: o.customer.name, email: o.customer.email, phone: o.customer.phone } : null,
    guestEmail: o.guestEmail,
    shippingName: o.shippingName,
    shippingAddress: o.shippingAddress,
    subtotal: num(o.subtotal),
    discountAmount: num(o.discountAmount),
    taxAmount: num(o.taxAmount),
    /** Whether the tax is already inside the prices, so it is not added to the total. */
    taxIncluded: o.taxIncluded,
    shippingAmount: num(o.shippingAmount),
    /** The delivery chosen at checkout, and the days it promised. */
    shippingMethod: o.shippingMethod,
    deliveryMinDays: o.deliveryMinDays,
    deliveryMaxDays: o.deliveryMaxDays,
    total: num(o.total),
    currency: o.currency,
    items: o.items.map((i) => {
      const units = lineUnits(i, o.shipments);
      return {
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      productTitleSnapshot: i.productTitleSnapshot,
      unitPrice: num(i.unitPrice),
      /** The MRP and the discount per unit when sold; unitMrp - unitDiscount = unitPrice. */
      unitMrp: num(i.unitMrpSnapshot),
      unitDiscount: num(i.unitDiscountSnapshot),
      quantity: i.quantity,
      returnedQuantity: i.returnedQuantity,
      /** Units sent, units still to put in a parcel, and units that can be refunded from each side. */
      shippedQuantity: units.shipped,
      toShipQuantity: units.toPack,
      refundableUnshipped: units.unshipped,
      refundableShipped: units.returnable,
      lineTotal: num(i.lineTotal),
      };
    }),
    /** What the shopper saved on the products' own discounts ("you saved Rs 200"), on what they bought. */
    savings: savingsOf(o.items),
    payments: o.payments.map((p) => ({
      id: p.id,
      method: toApi(p.method),
      amount: num(p.amount),
      tenderedAmount: num(p.tenderedAmount),
      changeGiven: p.tenderedAmount === null ? null : Number((Number(p.tenderedAmount.toString()) - Number(p.amount.toString())).toFixed(2)),
      status: toApi(p.status),
    })),
    returns: o.returns.map((r) => ({
      id: r.id,
      amount: num(r.amount),
      method: toApi(r.method),
      reason: r.reason,
      restocked: r.restocked,
      createdByUserId: r.createdByUserId,
      createdAt: r.createdAt,
      items: r.items.map((ri) => ({
        orderItemId: ri.orderItemId,
        productId: ri.productId,
        productTitleSnapshot: ri.productTitleSnapshot,
        quantity: ri.quantity,
        amount: num(ri.amount),
      })),
    })),
    refunds: o.refunds.map((r) => ({
      id: r.id,
      paymentId: r.paymentId,
      amount: num(r.amount),
      method: toApi(r.method),
      reason: r.reason,
      restocked: r.restocked,
      /** The units it covered; empty when only an amount was given back. */
      items: ((r.attempt?.items ?? []) as { orderItemId: string; quantity: number }[]).map((i) => ({ title: titleOf(i.orderItemId), quantity: i.quantity })),
      createdAt: r.createdAt,
    })),
    /** A card refund that was sent and never answered: finish it before doing anything else. */
    refundInProgress: open ? { amount: num(open.amount), startedAt: open.createdAt } : null,
    shipments: o.shipments.map((p) => ({
      id: p.id,
      carrier: p.carrier,
      trackingNumber: p.trackingNumber,
      status: toApi(p.status),
      shippedAt: p.shippedAt,
      deliveredAt: p.deliveredAt,
      items: p.items.map((i) => ({ orderItemId: i.orderItemId, title: titleOf(i.orderItemId), quantity: i.quantity })),
    })),
    createdAt: o.createdAt,
  };
}

/** The merchant's order page: the order with its history, newest first. */
export function toOrderDetailView(o: OrderDetail) {
  return {
    ...toOrderView(o),
    events: o.events.map((e) => ({
      id: e.id,
      type: e.type,
      message: e.message,
      data: e.data,
      /** Null when the shopper or ZYRO itself did it. */
      by: e.actor ? (e.actor.name ?? e.actor.email) : null,
      createdAt: e.createdAt,
    })),
    emails: o.outboxEmails.map((m) => ({ id: m.id, kind: m.kind, to: m.to, status: toApi(m.status), sentAt: m.sentAt, createdAt: m.createdAt })),
    returnRequests: o.returnRequests.map((r) => toReturnRequestView(r, titleOfIn(o))),
  };
}

const titleOfIn = (o: { items: { id: string; productTitleSnapshot: string }[] }) => (id: string) => o.items.find((i) => i.id === id)?.productTitleSnapshot ?? "";

export function toReturnRequestView(
  r: { id: string; status: string; items: Prisma.JsonValue; reason: string; reply: string | null; createdAt: Date; decidedAt: Date | null },
  titleOf: (orderItemId: string) => string
) {
  return {
    id: r.id,
    status: toApi(r.status),
    reason: r.reason,
    reply: r.reply,
    items: (r.items as { orderItemId: string; quantity: number }[]).map((i) => ({ orderItemId: i.orderItemId, title: titleOf(i.orderItemId), quantity: i.quantity })),
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
  };
}
