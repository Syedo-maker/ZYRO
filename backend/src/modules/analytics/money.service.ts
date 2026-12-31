import { prisma } from "../../lib/prisma";
import { toCsv } from "../../lib/csv";
import { cents, money } from "./analytics.service";

/**
 * Where a shop's money is: what came in and went back in a period, and what is still owed right now.
 *
 * This counts money on the day it moved (Payment.paidAt, Refund and OrderReturn dates). The sales report counts
 * an order on the day it was placed, so cash collected by a courier in March for a February order is a February
 * sale and March money. Raw SQL: every query filters on the tenant itself.
 */
const METHODS = ["CASH", "CARD", "COD", "BANK_TRANSFER", "STRIPE", "GATEWAY", "OTHER"] as const;
/** Every movement of money in the window, one row each: payments in, refunds and returns out. */
const movements = (tenantId: string, fromIso: string, toIso: string) => prisma.$queryRaw<{ at: Date; order_number: number; kind: string; method: string; amount: string }[]>`
  SELECT p."paidAt" AS at, o."orderNumber" AS order_number, 'in' AS kind, p."method"::text AS method, p."amount"::text AS amount
  FROM "Payment" p JOIN "Order" o ON o."id" = p."orderId"
  WHERE p."tenantId" = ${tenantId} AND p."status" IN ('SUCCEEDED', 'REFUNDED') AND p."paidAt" >= ${fromIso}::timestamp AND p."paidAt" < ${toIso}::timestamp
  UNION ALL
  SELECT r."createdAt", o."orderNumber", 'out', r."method"::text, r."amount"::text
  FROM "Refund" r JOIN "Order" o ON o."id" = r."orderId"
  WHERE r."tenantId" = ${tenantId} AND r."createdAt" >= ${fromIso}::timestamp AND r."createdAt" < ${toIso}::timestamp
  UNION ALL
  SELECT t."createdAt", o."orderNumber", 'out', t."method"::text, t."amount"::text
  FROM "OrderReturn" t JOIN "Order" o ON o."id" = t."orderId"
  WHERE t."tenantId" = ${tenantId} AND t."createdAt" >= ${fromIso}::timestamp AND t."createdAt" < ${toIso}::timestamp
  ORDER BY 1, 2`;

export const moneyService = {
  async summary(tenantId: string, from: Date, to: Date) {
    const [tenant, totals, owed] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { currency: true } }),
      prisma.$queryRaw<{ method: string; received: string; refunded: string }[]>`
        SELECT x."method"::text AS method, sum(x."received")::text AS received, sum(x."refunded")::text AS refunded
        FROM (
          SELECT "method", "amount" AS "received", 0 AS "refunded" FROM "Payment"
          WHERE "tenantId" = ${tenantId} AND "status" IN ('SUCCEEDED', 'REFUNDED') AND "paidAt" >= ${from.toISOString()}::timestamp AND "paidAt" < ${to.toISOString()}::timestamp
          UNION ALL
          SELECT "method", 0, "amount" FROM "Refund"
          WHERE "tenantId" = ${tenantId} AND "createdAt" >= ${from.toISOString()}::timestamp AND "createdAt" < ${to.toISOString()}::timestamp
          UNION ALL
          SELECT "method", 0, "amount" FROM "OrderReturn"
          WHERE "tenantId" = ${tenantId} AND "createdAt" >= ${from.toISOString()}::timestamp AND "createdAt" < ${to.toISOString()}::timestamp
        ) x GROUP BY 1`,
      // An order still waiting for its money. One that was cancelled or refused owes nothing.
      prisma.$queryRaw<{ what: string; orders: number; amount: string }[]>`
        SELECT CASE
                 WHEN p."method" = 'COD' AND o."fulfilment" = 'UNSHIPPED' THEN 'cash_to_send'
                 WHEN p."method" = 'COD' THEN 'cash_with_courier'
                 WHEN EXISTS (SELECT 1 FROM "PaymentProof" f WHERE f."orderId" = o."id" AND f."status" = 'pending') THEN 'transfer_to_check'
                 ELSE 'transfer_awaited'
               END AS what,
               count(DISTINCT o."id")::int AS orders, sum(p."amount")::text AS amount
        FROM "Payment" p JOIN "Order" o ON o."id" = p."orderId"
        WHERE p."tenantId" = ${tenantId} AND p."status" = 'PENDING' AND p."method" IN ('COD', 'BANK_TRANSFER') AND o."status" = 'PENDING'
        GROUP BY 1`,
    ]);
    const byMethod = METHODS.map((method) => {
      const row = totals.find((t) => t.method === method);
      const received = cents(row?.received);
      const refunded = cents(row?.refunded);
      return { method: method.toLowerCase(), received: money(received), refunded: money(refunded), kept: money(received - refunded) };
    }).filter((m) => m.received !== 0 || m.refunded !== 0);
    const sum = (key: "received" | "refunded" | "kept") => money(byMethod.reduce((s, m) => s + Math.round(m[key] * 100), 0));
    const waiting = (what: string) => {
      const row = owed.find((o) => o.what === what);
      return { orders: row?.orders ?? 0, amount: money(cents(row?.amount)) };
    };
    return {
      currency: tenant?.currency ?? "USD",
      received: sum("received"),
      refunded: sum("refunded"),
      kept: sum("kept"),
      byMethod,
      owedNow: {
        total: money(owed.reduce((s, o) => s + cents(o.amount), 0)),
        cashWithCourier: waiting("cash_with_courier"),
        cashToSend: waiting("cash_to_send"),
        transferToCheck: waiting("transfer_to_check"),
        transferAwaited: waiting("transfer_awaited"),
      },
    };
  },

  /** One line per movement, in the shop's own time; money that went back is negative. The column adds up to `kept`. */
  async export(tenantId: string, from: Date, to: Date, tzOffsetMinutes: number): Promise<string> {
    const [tenant, rows] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { currency: true } }),
      movements(tenantId, from.toISOString(), to.toISOString()),
    ]);
    const label: Record<string, string> = { CASH: "Cash", CARD: "Card machine", COD: "Cash on delivery", BANK_TRANSFER: "Bank transfer", STRIPE: "Card online", GATEWAY: "Online payment", OTHER: "Other" };
    return toCsv(
      ["Date", "Order", "Type", "Way to pay", "Amount", "Currency"],
      rows.map((r) => [
        new Date(r.at.getTime() + tzOffsetMinutes * 60_000).toISOString().slice(0, 16).replace("T", " "),
        r.order_number,
        r.kind === "in" ? "Payment" : "Refund",
        label[r.method] ?? r.method,
        r.kind === "in" ? Number(r.amount) : -Number(r.amount),
        tenant?.currency ?? "USD",
      ])
    );
  },
};
