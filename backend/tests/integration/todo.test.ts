/**
 * The dashboard's Home counts (GET /stores/{id}/to-do): each is a count over the whole store, a deleted
 * product is never something to reorder, another store's figures never leak in, and a person without the
 * Analytics permission is refused. Also: an exact product search (the dashboard's own) is not recorded
 * as something a shopper looked for.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;
const suffix = Date.now().toString(36);
const userIds: string[] = [];
const storeIds: string[] = [];

async function merchant(tag: string) {
  const reg = await request(app)
    .post("/api/v1/auth/register")
    .send({ email: `verify-todo-${tag}-${suffix}@example.com`, password: "password123", storeName: `Verify Todo ${tag}`, storeSlug: `verify-todo-${tag}-${suffix}` });
  const auth = { Authorization: `Bearer ${reg.body.accessToken}` };
  const storeId = (await request(app).get("/api/v1/users/me/stores").set(auth)).body[0].id as string;
  userIds.push(reg.body.user.id);
  storeIds.push(storeId);
  const add = async (title: string, stock: number) =>
    (await request(app).post(`/api/v1/stores/${storeId}/products`).set(auth).send({ title, price: 100, stock, category: "misc" }).expect(201)).body.id as string;
  const todo = () => request(app).get(`/api/v1/stores/${storeId}/to-do`).set(auth);
  return { auth, storeId, add, todo };
}

let A: Awaited<ReturnType<typeof merchant>>;
let B: Awaited<ReturnType<typeof merchant>>;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  A = await merchant("a");
  B = await merchant("b");
});

afterAll(async () => {
  await Product.deleteMany({ storeId: { $in: storeIds } });
  await prismaUnscoped.order.deleteMany({ where: { tenantId: { in: storeIds } } });
  await prismaUnscoped.tenant.deleteMany({ where: { id: { in: storeIds } } });
  await prismaUnscoped.user.deleteMany({ where: { email: { startsWith: "verify-todo-", endsWith: `${suffix}@example.com` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await prismaUnscoped.$disconnect();
});

it("a new store has nothing to do", async () => {
  const res = await A.todo().expect(200);
  expect(res.body).toEqual({ toShip: 0, transfersToCheck: 0, cashToCollect: 0, returnsToAnswer: 0, products: 0, lowStock: { total: 0, items: [] } });
});

it("counts the whole store, and only this store", async () => {
  const { tenantContext } = await import("../../src/lib/tenantContext");
  const { createOrder } = await import("../../src/modules/commerce/order.service");
  const plenty = await A.add("Plenty", 100);
  for (let i = 0; i < 7; i++) await A.add(`Nearly out ${i}`, i % 3);
  const place = (method: "STRIPE" | "COD" | "BANK_TRANSFER", status?: "PENDING") =>
    tenantContext.run(A.storeId, () =>
      createOrder({
        tenantId: A.storeId,
        channel: "ONLINE",
        guestEmail: "buyer@example.com",
        items: [{ productId: plenty, quantity: 1 }],
        ...(status ? { status } : {}),
        payments: [{ method, amount: 100, ...(status ? { status } : {}), ...(method === "STRIPE" ? { stripePaymentIntentId: `pi_todo_${suffix}_${Math.random()}` } : {}) }],
      }),
    );
  await place("STRIPE");
  await place("STRIPE");
  await place("COD", "PENDING");
  const transfer = await place("BANK_TRANSFER", "PENDING");
  await prismaUnscoped.paymentProof.create({
    data: { tenantId: A.storeId, orderId: transfer.id, imageUrl: "private/receipt.png", declaredAmount: 100, findings: [] },
  });

  const { body } = await A.todo().expect(200);
  expect(body).toMatchObject({ toShip: 3, transfersToCheck: 1, cashToCollect: 1, products: 8 });
  expect(body.lowStock.total).toBe(7);
  expect(body.lowStock.items).toHaveLength(5);
  expect(body.lowStock.items[0].quantity).toBe(0);

  expect((await B.todo().expect(200)).body).toMatchObject({ toShip: 0, transfersToCheck: 0, cashToCollect: 0, products: 0, lowStock: { total: 0 } });
});

it("a deleted product is not something to reorder", async () => {
  const id = await B.add("Gone", 1);
  expect((await B.todo()).body.lowStock.total).toBe(1);
  await Product.deleteOne({ _id: id, storeId: B.storeId }); // the stock row stays behind
  expect((await B.todo()).body.lowStock).toEqual({ total: 0, items: [] });
});

it("needs a sign-in and the Analytics permission", async () => {
  await request(app).get(`/api/v1/stores/${A.storeId}/to-do`).expect(401);
  await request(app).get(`/api/v1/stores/${A.storeId}/to-do`).set(B.auth).expect(403);
  const email = `verify-todo-staff-${suffix}@example.com`;
  await request(app).post(`/api/v1/stores/${A.storeId}/staff`).set(A.auth).send({ email, password: "password123", permissions: ["orders_write"] }).expect(201);
  const staff = (await request(app).post("/api/v1/auth/login").send({ email, password: "password123" })).body.accessToken;
  await request(app).get(`/api/v1/stores/${A.storeId}/to-do`).set("Authorization", `Bearer ${staff}`).expect(403);
});

it("an exact search is not recorded as a shopper's search", async () => {
  const count = () => prismaUnscoped.searchTermDaily.count({ where: { tenantId: B.storeId } });
  await request(app).get(`/api/v1/stores/${B.storeId}/products`).query({ q: "copper kettle", exact: 1 }).expect(200);
  await new Promise((r) => setTimeout(r, 300));
  expect(await count()).toBe(0);
  await request(app).get(`/api/v1/stores/${B.storeId}/products`).query({ q: "copper kettle" }).expect(200);
  for (let i = 0; i < 20 && (await count()) === 0; i++) await new Promise((r) => setTimeout(r, 100));
  expect(await count()).toBe(1);
});
