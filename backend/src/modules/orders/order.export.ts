import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { fromCents, toCents } from "../../lib/money";
import { toCsv } from "../../lib/csv";

const PAGE = 1000;
/** A file spreadsheets still open comfortably. A shop with more exports by date. */
export const EXPORT_LIMIT = 20_000;

/** The filtered orders as CSV, one row an order, newest first, read a page at a time. */
export async function exportOrders(where: Prisma.OrderWhereInput): Promise<string> {
  const rows: unknown[][] = [];
  let cursor: string | undefined;
  while (rows.length < EXPORT_LIMIT) {
    const page = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { items: true, payments: true, refunds: true, returns: true, customer: true, discountCode: true, shipments: { where: { status: { not: "CANCELLED" } } } },
    });
    for (const o of page) {
      const a = (o.shippingAddress ?? {}) as Record<string, string | null | undefined>;
      const refunded = [...o.refunds, ...o.returns].reduce((s, r) => s + toCents(r.amount), 0);
      rows.push([
        o.orderNumber,
        o.createdAt,
        o.channel.toLowerCase(),
        o.status.toLowerCase(),
        o.fulfilment.toLowerCase(),
        o.customer?.name ?? o.shippingName,
        o.customer?.email ?? o.guestEmail,
        a.phone ?? o.customer?.phone,
        a.line1,
        a.line2,
        a.city,
        a.state,
        a.postalCode,
        a.country,
        o.items.map((i) => `${i.quantity} x ${i.productTitleSnapshot}`).join("; "),
        o.currency,
        o.subtotal,
        o.discountAmount,
        o.discountCode?.code,
        o.shippingAmount,
        o.taxAmount,
        o.total,
        fromCents(refunded),
        [...new Set(o.payments.map((p) => p.method.toLowerCase()))].join("; "),
        o.shipments.map((s) => [s.carrier, s.trackingNumber].filter(Boolean).join(" ")).filter(Boolean).join("; "),
        o.tags.join("; "),
      ]);
    }
    if (page.length < PAGE) break;
    cursor = page[page.length - 1].id;
  }
  return toCsv(
    ["Order", "Placed", "Channel", "Status", "Shipping status", "Customer", "Email", "Phone", "Address", "Address line 2", "City", "State", "Postal code", "Country", "Items", "Currency", "Subtotal", "Discount", "Discount code", "Shipping", "Tax", "Total", "Refunded", "Paid by", "Tracking", "Tags"],
    rows.slice(0, EXPORT_LIMIT)
  );
}
