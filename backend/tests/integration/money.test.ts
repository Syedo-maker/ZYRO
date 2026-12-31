/**
 * The Money report against real Postgres: cash on delivery counts on the day it is collected and not the day it
 * was ordered, what is owed is exactly the orders still waiting, and the file adds up to the page.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";
import { parseCsv } from "../../src/lib/csv";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-money-${tag}-${suffix}@mail.zyro-tests.pk`;
let token: string;
let id: string;
let product: string;
let other: { token: string; id: string };

const call = async (method: "get" | "post", path: string, as = token, body?: unknown) => {
  const r = request(app)[method](`/api/v1${path}`).set("Authorization", `Bearer ${as}`);
  const res = await (body === undefined ? r : r.send(body as object));
  return { status: res.status, body: res.body, text: res.text };
};
const register = async (tag: string) => {
  const t = (await request(app).post("/api/v1/auth/register").send({ email: mail(tag), password: "password123", storeName: `Money ${tag}`, storeSlug: `e2e-money-${tag}-${suffix}`, currency: "PKR" })).body.accessToken as string;
  return { token: t, id: (await call("get", "/users/me/stores", t)).body[0].id as string };
};
type Pay = { method: string; amount: number; status?: string };
/** A real order through the shared order service, dated `when`. */
async function place(when: string, quantity: number, payments: Pay[], extra: object = {}) {
  const { createOrder } = await import("../../src/modules/commerce/order.service");
  const { tenantContext } = await import("../../src/lib/tenantContext");
  const waiting = payments.some((p) => p.status === "PENDING");
  const order = await tenantContext.run(id, () =>
    createOrder({ tenantId: id, channel: "ONLINE", guestEmail: "buyer@example.com", items: [{ productId: product, quantity }], payments, ...(waiting ? { status: "PENDING" } : {}), ...extra } as never)
  );
  await db.order.update({ where: { id: order.id }, data: { createdAt: new Date(when) } });
  return order.id;
}
const money = async (from: string, to: string) => (await call("get", `/stores/${id}/analytics/money?from=${from}&to=${to}`)).body;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  await (await import("../../src/lib/mongo")).connectMongo();
  ({ token, id } = await register("a"));
  other = await register("b");
  product = (await call("post", `/stores/${id}/products`, token, { title: "Mug", price: 100, stock: 100, category: "home" })).body.id;
}, 60_000);

afterAll(async () => {
  await (await import("../../src/models/Product.model")).Product.deleteMany({ storeId: id });
  await db.tenant.deleteMany({ where: { id: { in: [id, other.id] } } });
  await db.user.deleteMany({ where: { email: { endsWith: `-${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

it("money counts on the day it moved, and what is owed is the orders still waiting", async () => {
  // Ordered 20 days ago, collected today.
  const collected = await place(day(-20), 2, [{ method: "COD", amount: 200, status: "PENDING" }]);
  const sent = await place(day(-3), 3, [{ method: "COD", amount: 300, status: "PENDING" }]);
  await db.order.update({ where: { id: sent }, data: { fulfilment: "SHIPPED" } });
  await place(day(-1), 1, [{ method: "COD", amount: 100, status: "PENDING" }]);
  const refused = await place(day(-5), 1, [{ method: "COD", amount: 100, status: "PENDING" }]);
  const transfer = await place(day(-2), 4, [{ method: "BANK_TRANSFER", amount: 400, status: "PENDING" }]);
  await place(day(-2), 5, [{ method: "BANK_TRANSFER", amount: 500, status: "PENDING" }]);
  await db.paymentProof.create({ data: { tenantId: id, orderId: transfer, imageUrl: "x", declaredAmount: 400, findings: [] } });

  const before = await money(day(-10), day(1));
  expect(before).toMatchObject({ received: 0, refunded: 0, kept: 0, byMethod: [] });
  expect(before.owedNow).toEqual({
    total: 1600,
    cashWithCourier: { orders: 1, amount: 300 },
    cashToSend: { orders: 3, amount: 400 },
    transferToCheck: { orders: 1, amount: 400 },
    transferAwaited: { orders: 1, amount: 500 },
  });

  const settle = (orderId: string, body: object) => call("post", `/stores/${id}/payments/cod/orders/${orderId}/outcome`, token, body);
  expect((await settle(collected, { outcome: "collected", amount: 200 })).status).toBe(200);
  expect((await settle(refused, { outcome: "refused" })).status).toBe(200);
  const after = await money(day(-10), day(1));
  expect(after.byMethod).toEqual([{ method: "cod", received: 200, refunded: 0, kept: 200 }]);
  expect(after.owedNow.total).toBe(1300);
  expect(after.owedNow.cashToSend).toEqual({ orders: 1, amount: 100 });
  // The month it was ordered in got nothing.
  expect((await money(day(-25), day(-15))).received).toBe(0);
});

it("a split payment and a refund are counted by way to pay, and the file adds up to the page", async () => {
  const split = await place(day(-1), 3, [{ method: "CASH", amount: 100 }, { method: "CARD", amount: 200 }]);
  expect((await call("post", `/stores/${id}/orders/${split}/refund`, token, {})).status).toBe(200);
  await place(day(-1), 1, [{ method: "CASH", amount: 100 }]);
  const now = await money(day(-10), day(1));
  expect(now.byMethod).toEqual([
    { method: "cash", received: 200, refunded: 100, kept: 100 },
    { method: "card", received: 200, refunded: 200, kept: 0 },
    { method: "cod", received: 200, refunded: 0, kept: 200 },
  ]);
  expect(now).toMatchObject({ received: 600, refunded: 300, kept: 300 });

  const file = await call("get", `/stores/${id}/analytics/export?what=money&from=${day(-10)}&to=${day(1)}`);
  const [header, ...rows] = parseCsv(file.text).map((r) => r.cells);
  expect(header).toEqual(["Date", "Order", "Type", "Way to pay", "Amount", "Currency"]);
  expect(rows.reduce((s, r) => s + Number(r[4]), 0)).toBe(300);
  expect(rows.filter((r) => r[2] === "Refund").map((r) => Number(r[4])).sort()).toEqual([-100, -200]);
});

it("the day and product files match the sales report", async () => {
  const window = `from=${day(-28).slice(0, 10)}T00:00:00Z&to=${day(1).slice(0, 10)}T00:00:00Z`;
  const { body: report } = await call("get", `/stores/${id}/analytics/summary?${window}`);
  const read = async (what: string) => parseCsv((await call("get", `/stores/${id}/analytics/export?what=${what}&${window}`)).text).slice(1).map((r) => r.cells);
  const days = await read("days");
  expect(days).toHaveLength(report.daily.length);
  expect(days.reduce((s, r) => s + Number(r[6]), 0)).toBeCloseTo(report.totals.netSales, 2);
  const products = await read("products");
  expect(products.map((r) => [r[0], Number(r[1])])).toEqual(report.topProducts.map((p: { title: string; unitsSold: number }) => [p.title, p.unitsSold]));
});

it("another shop, a longer period than the plan and a wrong file name are refused", async () => {
  expect((await call("get", `/stores/${id}/analytics/money`, other.token)).status).toBe(403);
  expect((await call("get", `/stores/${other.id}/analytics/money`, other.token)).body).toMatchObject({ received: 0, owedNow: { total: 0 } });
  for (const path of ["money?", "export?what=money&"]) expect((await call("get", `/stores/${id}/analytics/${path}from=${day(-60)}&to=${day(0)}`)).status).toBe(402);
  expect((await call("get", `/stores/${id}/analytics/export?what=everything`)).status).toBe(400);
});
