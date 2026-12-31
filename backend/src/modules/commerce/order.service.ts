import { Types } from "mongoose";
import { prisma, PrismaTx } from "../../lib/prisma";
import { FOR_SALE, Product, sellableOf } from "../../models/Product.model";
import { Errors } from "../../errors/AppError";
import { pricedLine } from "../cart/cart.lines";
import { inventoryService } from "../inventory/inventory.service";
import { discountService } from "../discounts/discount.service";
import { usageService } from "../usage/usage.service";
import { queueEmail, queueMerchantEmail } from "../messages/outbox.service";
import { recordEvent } from "../orders/order.events";
import { calculateTotals, PricingDiscount, PricingResult, taxOf, type TaxRule } from "./pricing.service";

export type OrderChannel = "ONLINE" | "POS";
export type OrderPaymentMethod = "CASH" | "CARD" | "STRIPE" | "OTHER" | "COD" | "BANK_TRANSFER" | "GATEWAY";

export interface PricedLine {
  productId: string;
  /** Absent from a checkout snapshot frozen before variants existed: the product itself. */
  variantId?: string;
  variantTitle?: string | null;
  /** With the options bought: "Cotton shirt (Red, L)". */
  title: string;
  /** What the shopper pays per unit: the product's selling price. */
  unitPrice: number;
  /**
   * The product's actual price (MRP) per unit when priced, so the order line can keep it beside the
   * price paid. Absent from a checkout snapshot frozen before 2026-10-23, read then as the price paid.
   */
  unitMrp?: number;
  unitCost: number | null;
  quantity: number;
  taxable: boolean;
}

/**
 * A line's MRP and discount per unit, written with the order and never changed (a database check
 * keeps MRP minus discount equal to the price paid). In hundredths, so they add up exactly. A line
 * with no MRP (a snapshot from before) or an MRP below the price is recorded with no discount.
 */
export function priceSnapshot(line: Pick<PricedLine, "unitPrice" | "unitMrp">) {
  const paid = Math.round(line.unitPrice * 100);
  const mrp = Math.max(paid, Math.round((line.unitMrp ?? line.unitPrice) * 100));
  return { unitMrpSnapshot: (mrp / 100).toFixed(2), unitDiscountSnapshot: ((mrp - paid) / 100).toFixed(2) };
}

/** A priced cart frozen earlier (online checkout); the order is written exactly as priced. */
export interface OrderSnapshot {
  lines: PricedLine[];
  totals: PricingResult;
  /** The delivery area chosen, as it was called and promised then. */
  shipping?: { name: string; amount: number; minDays: number | null; maxDays: number | null };
  /** Where a card order goes, when the shopper told ZYRO and not the card page. */
  delivery?: { name: string; phone: string; address: ShippingAddress; offers?: boolean };
}

export interface ShippingAddress {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  /**
   * The number the courier rings before delivering. The card page does not collect one, so an order whose
   * address was typed there has none.
   */
  phone?: string | null;
}

/** `variantId` is needed for a product with options, and only then. */
export interface OrderItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
}

export interface CreateOrderInput {
  tenantId: string;
  channel: OrderChannel;
  /** When it was sold, for a sale the register made while offline. Defaults to now. */
  createdAt?: Date;
  /** The goods have already left the shop, so a stock count that is too low is corrected instead of refusing the order. */
  alreadyTaken?: boolean;
  /** Defaults to the tenant's default location. */
  locationId?: string;
  /** POS only: the user who rang up the sale. */
  cashierUserId?: string;
  /** POS only: the open register shift, why a manual discount was given, and a retry key. */
  shiftId?: string;
  discountReason?: string;
  clientRequestId?: string;
  customerId?: string;
  guestEmail?: string;
  /** Where an online order ships. */
  shipping?: { name?: string | null; address: ShippingAddress };
  /** What to sell. Ignored when `snapshot` is given. */
  items?: OrderItemInput[];
  /**
   * Use a snapshot taken at checkout instead of pricing from the live catalog. Online
   * orders need this: the shopper already paid the snapshot's total, so the order must
   * match it even if prices or tax changed since.
   */
  snapshot?: OrderSnapshot;
  /** Already validated by the discount module; this only applies it. Live pricing only. */
  discount?: (PricingDiscount & { discountCodeId?: string }) | null;
  /**
   * The discount code this order redeems (works with a snapshot too, whose totals already
   * include the discount). The use is counted in the same transaction that writes the order:
   * `strict` refuses the order if the code is no longer usable (in-store sales), `honour`
   * always records it (online orders, already paid at the discounted price). Defaults to strict.
   */
  discountCodeId?: string;
  redeem?: "strict" | "honour";
  /** Live pricing only. */
  shippingAmount?: number;
  /**
   * The payments on this order. They must add up to the order total exactly, whether the money is
   * already in hand or not: a cash-on-delivery order carries a PENDING payment for the full amount
   * from the moment it exists, so the order's books balance and nothing can be quietly under-billed.
   */
  payments: {
    method: OrderPaymentMethod;
    amount: number;
    /** Cash only: what the customer handed over (change is this minus `amount`). */
    tenderedAmount?: number;
    stripePaymentIntentId?: string;
    /**
     * Defaults to SUCCEEDED, which is every payment taken before the order exists. PENDING is for
     * money promised but not yet collected (Part E: cash on delivery, and a bank transfer waiting
     * for the merchant to check the screenshot).
     */
    status?: "SUCCEEDED" | "PENDING";
  }[];
  /**
   * What the order's own status should be. Defaults to COMPLETED for a POS sale and PAID for an
   * online one, which is right when the money is already in. An order whose payment is still
   * PENDING passes "PENDING" here, so it is never counted as paid.
   */
  status?: "PENDING" | "PAID" | "COMPLETED";
  tags?: string[];
  /** Who wrote it, when it was the shop and not the shopper (a draft order). The shop then needs no email about it. */
  placedByUserId?: string;
  stripeCheckoutSessionId?: string;
}

/**
 * Prices the items from the live catalog and the tenant's tax settings. Also what the POS
 * register calls to show live totals, so what it shows is exactly what createOrder charges.
 */
export async function priceFromCatalog(
  input: Pick<CreateOrderInput, "tenantId" | "items" | "discount" | "shippingAmount">,
  tax: TaxRule
): Promise<OrderSnapshot> {
  const items = input.items ?? [];
  if (items.length === 0) throw Errors.validation("An order needs at least one item");
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw Errors.validation("Item quantity must be a positive whole number");
    }
    if (!Types.ObjectId.isValid(item.productId)) throw Errors.notFound("Product");
  }

  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await Product.find({ storeId: input.tenantId, _id: { $in: productIds }, ...FOR_SALE });
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  for (const id of productIds) {
    if (!byId.has(id)) throw Errors.notFound("Product");
  }

  const lines: PricedLine[] = items.map((item) => {
    const sold = sellableOf(byId.get(item.productId)!, item.variantId);
    if (!sold) throw Errors.validation(`Choose an option of ${byId.get(item.productId)!.title}`);
    return { ...pricedLine(sold), quantity: item.quantity };
  });

  const totals = calculateTotals({
    lines,
    discount: input.discount ?? null,
    shippingAmount: input.shippingAmount,
    ...tax,
  });
  return { lines, totals };
}

/**
 * The one place orders are created, for every sales channel. Online checkout (via the
 * Stripe webhook) and the POS both call this; only the code in front of it differs.
 *
 * With live pricing, the caller supplies only product ids and quantities, never prices,
 * so a tampered client cannot change what is charged. Everything runs in one database
 * transaction: if stock is short or payments do not match the total, nothing is written
 * (no order, no stock change, and the order number is not consumed). Pass `outerTx` to
 * make the order part of a larger transaction (the webhook uses this to claim the
 * checkout record and create the order atomically).
 *
 * Callers must run inside tenantContext.run(tenantId, ...) so the tenant-scoping layer
 * can verify every query.
 */
export async function createOrder(input: CreateOrderInput, outerTx?: PrismaTx) {
  // Catalog lookups happen before the transaction opens, so no row locks are held while
  // waiting on MongoDB. With a snapshot there is nothing to look up.
  const tenantPreview = input.snapshot
    ? null
    : await prisma.tenant.findUnique({ where: { id: input.tenantId } });
  if (!input.snapshot && !tenantPreview) throw Errors.notFound("Store");
  const priced =
    input.snapshot ?? (await priceFromCatalog(input, taxOf(tenantPreview!)));

  const run = async (tx: PrismaTx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    if (!tenant) throw Errors.notFound("Store");

    const locationId =
      input.locationId ?? (await inventoryService.getDefaultLocationId(tx, input.tenantId));

    const { lines, totals } = priced;

    const paidCents = input.payments.reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
    if (paidCents !== totals.totalCents) {
      throw Errors.validation(
        `Payments (${(paidCents / 100).toFixed(2)}) must equal the order total (${totals.total})`
      );
    }

    // Incrementing (not reading) the counter takes a row lock, so two concurrent orders
    // can never be issued the same number.
    const { orderCounter } = await tx.tenant.update({
      where: { id: input.tenantId },
      data: { orderCounter: { increment: 1 } },
      select: { orderCounter: true },
    });

    const order = await tx.order.create({
      data: {
        tenantId: input.tenantId,
        orderNumber: orderCounter,
        createdAt: input.createdAt,
        channel: input.channel,
        locationId,
        cashierUserId: input.cashierUserId,
        shiftId: input.shiftId,
        discountReason: input.discountReason,
        clientRequestId: input.clientRequestId,
        customerId: input.customerId,
        guestEmail: input.guestEmail,
        shippingName: input.shipping?.name ?? undefined,
        shippingAddress: input.shipping ? { ...input.shipping.address } : undefined,
        status: input.status ?? (input.channel === "POS" ? "COMPLETED" : "PAID"),
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        taxIncluded: totals.taxIncluded ?? false,
        shippingAmount: totals.shippingAmount,
        shippingMethod: priced.shipping?.name,
        deliveryMinDays: priced.shipping?.minDays,
        deliveryMaxDays: priced.shipping?.maxDays,
        total: totals.total,
        currency: tenant.currency,
        discountCodeId: input.discountCodeId ?? input.discount?.discountCodeId,
        stripeCheckoutSessionId: input.stripeCheckoutSessionId,
        fulfilment: input.channel === "POS" ? "NOT_NEEDED" : "UNSHIPPED",
        tags: input.tags,
      },
      include: { customer: { select: { email: true } } },
    });

    await tx.orderItem.createMany({
      data: lines.map((line, i) => ({
        orderId: order.id,
        productId: line.productId,
        variantId: line.variantId ?? line.productId,
        variantTitle: line.variantTitle,
        productTitleSnapshot: line.title,
        unitPrice: line.unitPrice.toFixed(2),
        ...priceSnapshot(line),
        unitCostSnapshot: line.unitCost === null ? null : line.unitCost.toFixed(2),
        quantity: line.quantity,
        lineTotal: totals.lineTotals[i],
      })),
    });

    await tx.payment.createMany({
      data: input.payments.map((p) => ({
        tenantId: input.tenantId,
        orderId: order.id,
        method: p.method,
        stripePaymentIntentId: p.stripePaymentIntentId,
        amount: p.amount.toFixed(2),
        tenderedAmount: p.tenderedAmount === undefined ? undefined : p.tenderedAmount.toFixed(2),
        currency: tenant.currency,
        status: p.status ?? ("SUCCEEDED" as const),
      })),
    });

    if (input.discountCodeId) {
      await discountService.redeem(tx, { tenantId: input.tenantId, codeId: input.discountCodeId, mode: input.redeem ?? "strict", orderId: order.id, who: { customerId: input.customerId, email: input.guestEmail, phone: input.shipping?.address.phone } });
    }

    const taken = lines.map((l) => ({ productId: l.productId, variantId: l.variantId ?? l.productId, quantity: l.quantity }));
    if (input.alreadyTaken) await inventoryService.cover(tx, { tenantId: input.tenantId, locationId, items: taken, userId: input.cashierUserId });
    await inventoryService.deduct(tx, { tenantId: input.tenantId, locationId, orderId: order.id, items: taken, userId: input.cashierUserId });

    // The store's monthly counters (Part B), in this same transaction. An order still waiting for its cash or
    // transfer counts when the money arrives (cod.service.ts, proof.service.ts).
    if (input.payments.some((p) => (p.status ?? "SUCCEEDED") === "SUCCEEDED")) await usageService.recordOrder(tx, order);

    await recordEvent(tx, { tenantId: input.tenantId, orderId: order.id, type: "placed", userId: input.placedByUserId ?? input.cashierUserId, data: input.alreadyTaken ? { offline: true } : undefined });
    if (input.channel === "ONLINE") {
      await queueEmail(tx, { order, kind: "order_placed", dedupe: order.id });
      if (!input.placedByUserId) await queueMerchantEmail(tx, { order, kind: "new_order", dedupe: order.id });
    }

    return order;
  };

  return outerTx ? run(outerTx) : prisma.$transaction(run);
}
