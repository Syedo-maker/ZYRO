import { Prisma } from "@prisma/client";
import { FOR_SALE, Product, sellableOf } from "../../models/Product.model";
import { Errors } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { pricedLine } from "../cart/cart.lines";
import { createOrder, type PricedLine } from "../commerce/order.service";
import { calculateTotals } from "../commerce/pricing.service";
import { saleService } from "./sale.service";
import { shiftService, toCents } from "./shift.service";
import type { OfflineSaleInput } from "./pos.validation";

/** Tags the shop sees on such an order. */
const OFFLINE = "offline";
const CHECK_PRICE = "check price";

const bySale = (tenantId: string, clientRequestId: string) => prisma.order.findFirst({ where: { tenantId, clientRequestId }, select: { id: true } });

/**
 * Records a cash sale the register made while it had no internet. It has already happened, so it is only
 * refused when it makes no sense (its own sums do not add up, or the shift is not this shop's). A price that
 * is lower than the shop's own today, or a product that has gone since, is recorded as charged and tagged for the owner to
 * look at. Sent again, it answers with the order it made the first time.
 */
export async function recordOfflineSale(tenantId: string, userId: string, input: OfflineSaleInput) {
  const before = await bySale(tenantId, input.clientRequestId);
  if (before) return { sale: await saleService.presentSale(tenantId, before.id), replayed: true };

  const shift = await prisma.posShift.findFirst({ where: { id: input.shiftId, tenantId } });
  if (!shift) throw Errors.notFound("Shift");

  const totals = calculateTotals({
    lines: input.items,
    discount: input.discountAmount > 0 ? { type: "FIXED", value: input.discountAmount } : null,
    taxRatePercent: input.taxRate,
    taxIncluded: input.taxIncluded,
  });
  if (totals.totalCents !== toCents(input.total)) throw Errors.validation(`The sale's items come to ${totals.total}, not ${input.total.toFixed(2)}`);
  if (toCents(input.tendered) < totals.totalCents) throw Errors.validation("The cash handed over is less than the total");

  const [tenant, products, customer, cashier, discount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { ownerId: true, posMaxDiscountPercent: true } }),
    Product.find({ storeId: tenantId, _id: { $in: input.items.map((i) => i.productId) }, ...FOR_SALE }),
    input.customerId ? prisma.customer.findFirst({ where: { id: input.customerId, tenantId }, select: { id: true } }) : null,
    prisma.staffMember.findFirst({ where: { tenantId, userId: input.cashierUserId }, select: { userId: true } }),
    input.discountId ? prisma.discountCode.findFirst({ where: { id: input.discountId, tenantId, automatic: true }, select: { id: true } }) : null,
  ]);
  const byId = new Map(products.map((p) => [p._id.toString(), p]));

  let check = false;
  const lines: PricedLine[] = input.items.map((i) => {
    const doc = byId.get(i.productId);
    const now = doc ? sellableOf(doc, i.variantId) : null;
    if (!now || toCents(i.unitPrice) < toCents(now.unitPrice)) check = true;
    return now ? { ...pricedLine(now), title: i.title, unitPrice: i.unitPrice, quantity: i.quantity, taxable: i.taxable } : { ...i, unitCost: null };
  });
  // Only a manual discount is held to the cashier's limit; the shop's own offers are the shop's choice.
  const percent = toCents(totals.subtotal) > 0 ? (input.discountAmount * 10000) / toCents(totals.subtotal) : 0;
  if (!discount && percent > Number(tenant?.posMaxDiscountPercent ?? 0) + 0.01 && input.cashierUserId !== tenant?.ownerId) check = true;

  // Whoever was at the register then, when they still work here; otherwise whoever sent it.
  const cashierUserId = cashier?.userId ?? (input.cashierUserId === tenant?.ownerId ? tenant.ownerId : userId);
  const soldAt = new Date(Math.min(Date.now(), Math.max(input.soldAt.getTime(), shift.openedAt.getTime())));

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ status: string }[]>`SELECT "status"::text FROM "PosShift" WHERE "id" = ${shift.id} AND "tenantId" = ${tenantId} FOR UPDATE`;
      const order = await createOrder(
        {
          tenantId,
          channel: "POS",
          createdAt: soldAt,
          alreadyTaken: true,
          locationId: shift.locationId,
          cashierUserId,
          shiftId: shift.id,
          discountReason: input.discountReason ?? undefined,
          discountCodeId: discount?.id,
          redeem: "honour",
          clientRequestId: input.clientRequestId,
          customerId: customer?.id,
          tags: [OFFLINE, ...(check ? [CHECK_PRICE] : [])],
          snapshot: { lines, totals },
          payments: [{ method: "CASH", amount: input.total, tenderedAmount: input.tendered }],
        },
        tx
      );
      if (locked?.status === "CLOSED") await shiftService.addLateCash(tx, tenantId, shift.id, totals.totalCents);
      return order.id;
    });
    return { sale: await saleService.presentSale(tenantId, orderId), replayed: false };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const winner = await bySale(tenantId, input.clientRequestId);
      if (winner) return { sale: await saleService.presentSale(tenantId, winner.id), replayed: true };
    }
    throw err;
  }
}
