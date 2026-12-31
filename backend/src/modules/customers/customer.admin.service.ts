import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { toCsv } from "../../lib/csv";
import { Errors } from "../../errors/AppError";
import { uniqueTags } from "../orders/order.tags";
import { phoneKeyOf } from "./customer.service";
import type { CustomerDetails, ListCustomersQuery } from "./customer.routes";

interface Row {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  tags: string[];
  createdAt: Date;
  orders: number;
  spent: string;
  lastOrderAt: Date | null;
}

const present = (r: Row) => ({ ...r, spent: Number(r.spent) });
const like = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

const SORT: Record<ListCustomersQuery["sort"], Prisma.Sql> = {
  last_order: Prisma.sql`"lastOrderAt" DESC NULLS LAST, c."createdAt" DESC`,
  spent: Prisma.sql`COALESCE(s."spent", 0) DESC, c."createdAt" DESC`,
  orders: Prisma.sql`"orders" DESC, c."createdAt" DESC`,
  newest: Prisma.sql`c."createdAt" DESC`,
};

function whereSql(tenantId: string, q: Pick<ListCustomersQuery, "q" | "tag">): Prisma.Sql {
  const digits = (q.q ?? "").replace(/\D/g, "").slice(-10);
  const parts = [Prisma.sql`c."tenantId" = ${tenantId}`];
  // A person whose data was erased keeps their orders but is not a customer to look up any more.
  parts.push(Prisma.sql`(c."name" IS NOT NULL OR c."email" IS NOT NULL OR c."phone" IS NOT NULL)`);
  if (q.tag) parts.push(Prisma.sql`${q.tag} = ANY(c."tags")`);
  if (q.q) {
    parts.push(
      Prisma.sql`(c."name" ILIKE ${like(q.q)} OR c."email" ILIKE ${like(q.q)} OR ${digits.length >= 4 ? Prisma.sql`c."phoneKey" LIKE ${`%${digits}%`}` : Prisma.sql`FALSE`})`
    );
  }
  return Prisma.join(parts, " AND ");
}

/** What each customer ordered and paid, less what they were refunded. Raw SQL, so the store is named in every part. */
const statsSql = (tenantId: string, customerId?: string) => Prisma.sql`
  SELECT o."customerId",
         count(*) FILTER (WHERE o."status" <> 'CANCELLED')::int AS "orders",
         sum(COALESCE(p."paid", 0) - COALESCE(r."back", 0) - COALESCE(rt."back", 0)) AS "spent",
         max(o."createdAt") AS "lastOrderAt"
  FROM "Order" o
  LEFT JOIN (SELECT "orderId", sum("amount") AS "paid" FROM "Payment" WHERE "tenantId" = ${tenantId} AND "status" IN ('SUCCEEDED', 'REFUNDED') GROUP BY 1) p ON p."orderId" = o."id"
  LEFT JOIN (SELECT "orderId", sum("amount") AS "back" FROM "Refund" WHERE "tenantId" = ${tenantId} GROUP BY 1) r ON r."orderId" = o."id"
  LEFT JOIN (SELECT "orderId", sum("amount") AS "back" FROM "OrderReturn" WHERE "tenantId" = ${tenantId} GROUP BY 1) rt ON rt."orderId" = o."id"
  WHERE o."tenantId" = ${tenantId} AND ${customerId ? Prisma.sql`o."customerId" = ${customerId}` : Prisma.sql`o."customerId" IS NOT NULL`}
  GROUP BY 1`;

const rowsSql = (tenantId: string, where: Prisma.Sql, order: Prisma.Sql, limit: number, offset: number, customerId?: string) => prisma.$queryRaw<Row[]>`
  SELECT c."id", c."name", c."email", c."phone", c."tags", c."createdAt",
         COALESCE(s."orders", 0)::int AS "orders", COALESCE(s."spent", 0)::text AS "spent", s."lastOrderAt" AS "lastOrderAt"
  FROM "Customer" c LEFT JOIN (${statsSql(tenantId, customerId)}) s ON s."customerId" = c."id"
  WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`;

async function currencyOf(tenantId: string) {
  return (await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { currency: true } })).currency;
}

const taken = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** The merchant's view of their customers. Every query names the store. */
export const customerAdminService = {
  async list(tenantId: string, q: ListCustomersQuery) {
    const where = whereSql(tenantId, q);
    const [rows, [{ total }], currency] = await Promise.all([
      rowsSql(tenantId, where, SORT[q.sort], q.limit, q.offset),
      prisma.$queryRaw<[{ total: number }]>`SELECT count(*)::int AS total FROM "Customer" c WHERE ${where}`,
      currencyOf(tenantId),
    ]);
    return { data: rows.map(present), currency, pagination: { total, limit: q.limit, offset: q.offset } };
  },

  async export(tenantId: string, q: ListCustomersQuery): Promise<string> {
    const [rows, currency] = await Promise.all([rowsSql(tenantId, whereSql(tenantId, q), SORT[q.sort], 50_000, 0), currencyOf(tenantId)]);
    return toCsv(
      ["Name", "Email", "Phone", "Orders", `Total spent (${currency})`, "Last order", "Customer since", "Tags"],
      rows.map((r) => [r.name, r.email, r.phone, r.orders, r.spent, r.lastOrderAt, r.createdAt, r.tags.join("; ")])
    );
  },

  async tags(tenantId: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ tag: string }[]>`
      SELECT t AS tag FROM "Customer" c, unnest(c."tags") t WHERE c."tenantId" = ${tenantId} GROUP BY t ORDER BY count(*) DESC, t LIMIT 50`;
    return rows.map((r) => r.tag);
  },

  async get(tenantId: string, customerId: string) {
    const [[row], customer, currency, recent] = await Promise.all([
      rowsSql(tenantId, Prisma.sql`c."tenantId" = ${tenantId} AND c."id" = ${customerId}`, SORT.newest, 1, 0, customerId),
      prisma.customer.findFirst({ where: { id: customerId, tenantId }, select: { note: true, userId: true, offersAgreedAt: true, offersStoppedAt: true } }),
      currencyOf(tenantId),
      prisma.order.findMany({ where: { tenantId, customerId, channel: "ONLINE" }, orderBy: { createdAt: "desc" }, take: 50, select: { shippingName: true, shippingAddress: true } }),
    ]);
    if (!row || !customer) throw Errors.notFound("Customer");

    // The places they had orders sent, newest first, each once.
    const addresses = new Map<string, Record<string, unknown>>();
    for (const o of recent) {
      const a = o.shippingAddress as Record<string, string | null> | null;
      if (!a?.line1) continue;
      const key = [a.line1, a.line2, a.city].map((v) => (v ?? "").trim().toLowerCase()).join("|");
      if (!addresses.has(key)) addresses.set(key, { name: o.shippingName, ...a });
    }
    return {
      ...present(row),
      currency,
      note: customer.note,
      /** They sign in with this email, so only they can change it. */
      hasAccount: customer.userId !== null,
      /** Emails about offers: agreed, stopped by them, or never asked. */
      offers: customer.offersStoppedAt ? "stopped" : customer.offersAgreedAt ? "agreed" : "none",
      addresses: [...addresses.values()].slice(0, 5),
    };
  },

  async create(tenantId: string, { offers, ...input }: CustomerDetails) {
    const phoneKey = phoneKeyOf(input.phone);
    if (phoneKey && (await prisma.customer.findFirst({ where: { tenantId, phoneKey }, select: { id: true } }))) {
      throw Errors.conflict("A customer with this phone number already exists");
    }
    try {
      const { id } = await prisma.customer.create({ data: { ...input, tenantId, phoneKey, tags: uniqueTags(input.tags ?? []), ...(offers && input.email ? { offersAgreedAt: new Date() } : {}) } });
      return this.get(tenantId, id);
    } catch (err) {
      if (taken(err)) throw Errors.conflict("A customer with this email already exists");
      throw err;
    }
  },

  async update(tenantId: string, customerId: string, { offers, ...input }: CustomerDetails) {
    const current = await prisma.customer.findFirst({ where: { id: customerId, tenantId } });
    if (!current) throw Errors.notFound("Customer");
    if (input.email !== undefined && input.email !== current.email && current.userId) {
      throw Errors.conflict("This customer signs in with their email, so only they can change it");
    }
    if (offers && current.offersStoppedAt) throw Errors.conflict("They stopped these emails, so only they can start them again");
    // Another address is another agreement.
    const moved = input.email !== undefined && input.email !== current.email;
    const agreed = offers === undefined ? (moved ? { offersAgreedAt: null } : {}) : { offersAgreedAt: offers ? (moved ? null : current.offersAgreedAt) ?? new Date() : null };
    const next = { name: current.name, email: current.email, phone: current.phone, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
    if (!next.name && !next.email && !next.phone) throw Errors.validation("Keep a name, email or phone");
    try {
      await prisma.customer.updateMany({
        where: { id: customerId, tenantId },
        data: { ...input, ...agreed, ...(input.phone !== undefined ? { phoneKey: phoneKeyOf(input.phone) } : {}), ...(input.tags ? { tags: uniqueTags(input.tags) } : {}) },
      });
    } catch (err) {
      if (taken(err)) throw Errors.conflict("A customer with this email already exists");
      throw err;
    }
    return this.get(tenantId, customerId);
  },
};
