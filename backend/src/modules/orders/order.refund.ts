import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma, type PrismaTx } from "../../lib/prisma";
import { fromCents, toCents } from "../../lib/money";
import { getStripeGateway } from "../../lib/stripe";
import { AppError, Errors } from "../../errors/AppError";
import { errorMessage, logger } from "../../lib/logger";
import { addedTaxCents, refundForUnits } from "../commerce/refundMath";
import { inventoryService } from "../inventory/inventory.service";
import { queueEmail } from "../messages/outbox.service";
import { usageService } from "../usage/usage.service";
import { recordEvent } from "./order.events";
import { lockOrder } from "./order.lock";
import { REFUNDABLE } from "./order.rules";
import { lineUnits, refreshFulfilment, trimUnsentParcels } from "./order.shipping";
import type { RefundInput } from "./order.validation";

/**
 * Giving money back, in full or in part.
 *
 *   1. With the order locked, work out exactly what is refunded and save it as an open RefundAttempt.
 *   2. Ask the card provider for the card part, with a key made from that saved attempt.
 *   3. With the order locked again, close the attempt and write the refund, the stock and the history.
 *
 * If the provider's answer never arrives the attempt stays open. Asking again finishes that same attempt
 * with the same key, so the customer is never paid twice, and no other refund, shipment or cancellation can
 * start in between. Cash, transfers and other methods have no provider: ZYRO records what the shop paid back.
 */

interface AttemptItem {
  orderItemId: string;
  quantity: number;
  /** Whether these units had already been sent to the customer. */
  shipped: boolean;
  restock: boolean;
}
interface Allocation {
  paymentId: string;
  cents: number;
}

const include = {
  items: true,
  payments: { include: { refunds: true }, orderBy: { createdAt: "asc" } },
  returns: true,
  customer: true,
  shipments: { include: { items: true } },
} satisfies Prisma.OrderInclude;
type RefundableOrder = Prisma.OrderGetPayload<{ include: typeof include }>;

/** What each payment can still give back. */
function remainingByPayment(order: RefundableOrder): Allocation[] {
  return order.payments
    .filter((p) => p.status === "SUCCEEDED")
    .map((p) => ({ paymentId: p.id, cents: toCents(p.amount) - p.refunds.reduce((s, r) => s + toCents(r.amount), 0) }))
    .filter((p) => p.cents > 0);
}

/** Works out a refund without changing anything: which units, how much for them, and from which payments. */
export function planRefund(order: RefundableOrder, input: RefundInput) {
  if (!REFUNDABLE.includes(order.status)) throw Errors.conflict(`An order that is ${order.status.toLowerCase()} cannot be refunded`);
  const pos = order.channel === "POS";
  const everything = !input.items && input.amount === undefined;
  if (pos && order.items.some((i) => i.returnedQuantity > 0)) {
    throw Errors.conflict("Part of this order was already returned; return the remaining items instead of refunding the whole order");
  }
  if (pos && !everything) throw Errors.conflict("Return items of an in-store sale at the register");

  const available = remainingByPayment(order);
  const remainingCents = available.reduce((s, p) => s + p.cents, 0);
  if (remainingCents <= 0) throw Errors.conflict("This order has already been refunded");

  // Units still in the shop go back on the shelf unless told otherwise; units already sent do not.
  const items: AttemptItem[] = [];
  const add = (orderItemId: string, quantity: number, shipped: boolean) =>
    quantity > 0 && items.push({ orderItemId, quantity, shipped, restock: input.restock ?? !shipped });

  if (everything) {
    for (const item of order.items) {
      const u = lineUnits(item, order.shipments);
      // A counter sale left the shop with the customer.
      if (pos) add(item.id, item.quantity, true);
      else {
        add(item.id, u.unshipped, false);
        add(item.id, u.returnable, true);
      }
    }
  } else {
    const wanted = new Map<string, { id: string; shipped: boolean; quantity: number }>();
    for (const line of input.items ?? []) {
      const item = order.items.find((i) => i.id === line.orderItemId);
      if (!item) throw Errors.validation("One of the items is not part of this order");
      const u = lineUnits(item, order.shipments);
      // When only one kind is left there is nothing to choose.
      const shipped = line.shipped ?? u.unshipped === 0;
      const key = `${item.id}:${shipped}`;
      const row = wanted.get(key) ?? { id: item.id, shipped, quantity: 0 };
      row.quantity += line.quantity;
      wanted.set(key, row);
      const left = shipped ? u.returnable : u.unshipped;
      if (row.quantity > left) {
        throw Errors.conflict(left === 0 ? `${item.productTitleSnapshot} has already been refunded` : `Only ${left} of ${item.productTitleSnapshot} can still be refunded`);
      }
    }
    for (const row of wanted.values()) add(row.id, row.quantity, row.shipped);
  }

  const money = { subtotalCents: toCents(order.subtotal), discountCents: toCents(order.discountAmount), taxCents: addedTaxCents(order) };
  const shippingCents = Math.min(toCents(order.shippingAmount), remainingCents);
  const refundedNow = (id: string) => items.filter((i) => i.orderItemId === id).reduce((s, i) => s + i.quantity, 0);
  const allGoods = order.items.every((i) => i.returnedQuantity + refundedNow(i.id) >= i.quantity);
  // The last goods settle to the exact remainder, so rounding never leaves a paisa behind.
  const goodsCents = allGoods
    ? remainingCents - shippingCents
    : Math.min(remainingCents, items.reduce((s, i) => s + refundForUnits(money, toCents(order.items.find((x) => x.id === i.orderItemId)!.unitPrice), i.quantity), 0));

  const amountCents = everything
    ? remainingCents
    : input.amount !== undefined
      ? toCents(input.amount)
      : Math.min(remainingCents, goodsCents + (input.shipping ? shippingCents : 0));
  if (amountCents <= 0) throw Errors.validation("Enter an amount to refund");
  if (amountCents > remainingCents) throw Errors.conflict(`At most ${order.currency} ${fromCents(remainingCents)} can still be refunded`);

  const allocations: Allocation[] = [];
  let left = amountCents;
  for (const p of available) {
    const cents = Math.min(left, p.cents);
    if (cents > 0) allocations.push({ paymentId: p.paymentId, cents });
    left -= cents;
  }
  return { items, allocations, amountCents, goodsCents, shippingCents, remainingCents };
}

/** Two requests for the same thing are one refund; a different one has to wait. */
const fingerprintOf = (input: RefundInput, cancelsOrder: boolean) =>
  createHash("sha256")
    .update(JSON.stringify([cancelsOrder, input.amount ?? null, input.shipping ?? false, input.restock ?? null, input.items?.map((i) => [i.orderItemId, i.quantity, i.shipped ?? null]) ?? null]))
    .digest("hex");

const load = (tx: PrismaTx | typeof prisma, tenantId: string, orderId: string) => tx.order.findFirst({ where: { id: orderId, tenantId }, include });

/** The card provider said no, as opposed to not answering: nothing was paid and asking again will not help. */
const isRefusal = (err: unknown) => ["StripeInvalidRequestError", "StripeCardError"].includes((err as { type?: string } | null)?.type ?? "");

async function send(attemptId: string, tenantId: string): Promise<void> {
  const attempt = await prisma.refundAttempt.findFirst({ where: { id: attemptId, tenantId }, include: { order: { include: { payments: true } } } });
  if (!attempt || attempt.status !== "OPEN") throw Errors.conflict("This refund has already been made");

  const stripeRefunds: Record<string, string> = {};
  for (const { paymentId, cents } of attempt.allocations as unknown as Allocation[]) {
    const payment = attempt.order.payments.find((p) => p.id === paymentId);
    if (payment?.method !== "STRIPE" || !payment.stripePaymentIntentId) continue;
    try {
      // shortcut: Stripe forgets a key after about a day, so an attempt left open for longer is not
      // protected against a second payout of a partial refund; look the refund up at Stripe first if
      // attempts ever stay open that long.
      const refund = await getStripeGateway().refundPaymentIntent(payment.stripePaymentIntentId, `refund-${attempt.id}-${paymentId}`, cents);
      stripeRefunds[paymentId] = refund.id;
    } catch (err) {
      if (isRefusal(err) && Object.keys(stripeRefunds).length === 0) {
        await prisma.refundAttempt.updateMany({ where: { id: attempt.id, tenantId, status: "OPEN" }, data: { status: "FAILED", openKey: null, finishedAt: new Date() } });
        throw Errors.conflict(`The card provider refused this refund: ${errorMessage(err)}`);
      }
      if (err instanceof AppError) throw err;
      logger.error({ attemptId: attempt.id, err: errorMessage(err) }, "a card refund did not finish; it can be tried again safely");
      throw Errors.serviceUnavailable("The card provider did not answer. Try the refund again: the customer will not be paid twice.");
    }
  }
  await finish(attempt.id, tenantId, stripeRefunds);
}

async function finish(attemptId: string, tenantId: string, stripeRefunds: Record<string, string>): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const found = await tx.refundAttempt.findFirst({ where: { id: attemptId, tenantId } });
    if (!found) throw Errors.notFound("Refund");
    await lockOrder(tx, tenantId, found.orderId);
    const claim = await tx.refundAttempt.updateMany({ where: { id: attemptId, tenantId, status: "OPEN" }, data: { status: "DONE", openKey: null, finishedAt: new Date() } });
    if (claim.count === 0) throw Errors.conflict("This refund has already been made");

    const order = (await load(tx, tenantId, found.orderId))!;
    const items = found.items as unknown as AttemptItem[];
    const allocations = found.allocations as unknown as Allocation[];

    // Cash handed back at the counter comes out of whichever drawer is open now.
    const openShift =
      order.channel === "POS" && order.locationId ? await tx.posShift.findFirst({ where: { tenantId, locationId: order.locationId, status: "OPEN" } }) : null;

    for (const { paymentId, cents } of allocations) {
      const payment = order.payments.find((p) => p.id === paymentId)!;
      const refund = await tx.refund.create({
        data: {
          tenantId,
          orderId: order.id,
          shiftId: openShift?.id,
          paymentId,
          attemptId,
          amount: fromCents(cents),
          currency: payment.currency,
          method: payment.method,
          stripeRefundId: stripeRefunds[paymentId],
          reason: found.reason,
          restocked: items.some((i) => i.restock),
          createdByUserId: found.createdByUserId,
        },
      });
      await usageService.recordRefund(tx, refund);
      const paidBack = payment.refunds.reduce((s, r) => s + toCents(r.amount), 0) + cents;
      if (paidBack >= toCents(payment.amount)) await tx.payment.updateMany({ where: { id: paymentId, tenantId }, data: { status: "REFUNDED" } });
    }

    for (const i of items) {
      await tx.orderItem.update({
        where: { id: i.orderItemId },
        data: { returnedQuantity: { increment: i.quantity }, ...(i.shipped ? {} : { cancelledQuantity: { increment: i.quantity } }) },
      });
    }
    const back = items.filter((i) => i.restock);
    if (back.length > 0) {
      await inventoryService.restock(tx, {
        tenantId,
        locationId: order.locationId ?? (await inventoryService.getDefaultLocationId(tx, tenantId)),
        orderId: order.id,
        items: back.map((i) => {
          const line = order.items.find((x) => x.id === i.orderItemId)!;
          return { productId: line.productId, variantId: line.variantId, quantity: i.quantity };
        }),
        userId: found.createdByUserId ?? undefined,
      });
    }

    const amount = Number(found.amount.toString());
    const allPaidBack = remainingByPayment(order).reduce((s, p) => s + p.cents, 0) === toCents(found.amount);
    const status = found.cancelsOrder ? "CANCELLED" : allPaidBack ? "REFUNDED" : null;
    if (status) {
      await tx.order.updateMany({ where: { id: order.id, tenantId }, data: { status } });
      // A parcel that has not left yet no longer needs to go.
      await tx.shipment.updateMany({ where: { orderId: order.id, tenantId, status: "PENDING" }, data: { status: "CANCELLED" } });
    } else if (order.channel === "ONLINE") {
      await trimUnsentParcels(tx, tenantId, order.id);
      await refreshFulfilment(tx, tenantId, order.id);
    }
    if (found.returnRequestId) {
      await tx.returnRequest.updateMany({ where: { id: found.returnRequestId, tenantId, status: { in: ["REQUESTED", "APPROVED"] } }, data: { status: "CLOSED", openKey: null } });
    }

    const lines = items.map((i) => ({ title: order.items.find((x) => x.id === i.orderItemId)!.productTitleSnapshot, quantity: i.quantity }));
    await recordEvent(tx, {
      tenantId,
      orderId: order.id,
      type: found.cancelsOrder ? "cancelled" : "refunded",
      userId: found.createdByUserId,
      data: { amount, reason: found.reason, items: lines },
    });
    await queueEmail(tx, { order, kind: found.cancelsOrder ? "cancelled" : "refunded", dedupe: attemptId, data: { amount } });
  });
}

export const refundService = {
  async preview(tenantId: string, orderId: string, input: RefundInput) {
    const order = await load(prisma, tenantId, orderId);
    if (!order) throw Errors.notFound("Order");
    const plan = planRefund(order, input);
    return {
      items: plan.goodsCents / 100,
      shipping: plan.shippingCents / 100,
      amount: plan.amountCents / 100,
      remaining: plan.remainingCents / 100,
      currency: order.currency,
    };
  },

  async request(tenantId: string, orderId: string, userId: string, input: RefundInput, opts: { cancelsOrder?: boolean } = {}): Promise<void> {
    const cancelsOrder = opts.cancelsOrder ?? false;
    const fingerprint = fingerprintOf(input, cancelsOrder);
    const attemptId = await prisma.$transaction(async (tx) => {
      await lockOrder(tx, tenantId, orderId);
      const open = await tx.refundAttempt.findFirst({ where: { tenantId, openKey: orderId } });
      if (open) {
        if (open.fingerprint === fingerprint) return open.id;
        throw Errors.conflict("A refund for this order is still being sent. Finish it first.");
      }
      const order = (await load(tx, tenantId, orderId))!;
      if (cancelsOrder && (order.status !== "PAID" || order.fulfilment !== "UNSHIPPED")) {
        throw Errors.conflict("Only an order that has not shipped can be cancelled; use a refund instead");
      }
      const plan = planRefund(order, input);
      if (input.returnRequestId && !(await tx.returnRequest.findFirst({ where: { id: input.returnRequestId, tenantId, orderId } }))) {
        throw Errors.notFound("Return request");
      }
      const attempt = await tx.refundAttempt.create({
        data: {
          tenantId,
          orderId,
          openKey: orderId,
          fingerprint,
          items: plan.items as unknown as Prisma.InputJsonValue,
          allocations: plan.allocations as unknown as Prisma.InputJsonValue,
          amount: fromCents(plan.amountCents),
          reason: input.reason || null,
          restock: plan.items.some((i) => i.restock),
          cancelsOrder,
          returnRequestId: input.returnRequestId,
          createdByUserId: userId,
        },
      });
      return attempt.id;
    });
    await send(attemptId, tenantId);
  },

  /** Finishes a refund whose card part never got an answer. */
  async resume(tenantId: string, orderId: string): Promise<void> {
    const open = await prisma.refundAttempt.findFirst({ where: { tenantId, openKey: orderId } });
    if (!open) throw Errors.conflict("This order has no refund waiting to be finished");
    await send(open.id, tenantId);
  },
};
