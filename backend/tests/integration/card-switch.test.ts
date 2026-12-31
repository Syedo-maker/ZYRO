/**
 * Stripe keys alone never let shoppers pay a shop by card. There is one Stripe account, ZYRO's own, so
 * the money would not reach the shop. Plan billing, where the money is ZYRO's, needs only the keys.
 */
process.env.RATE_LIMIT_ENABLED = "false";
process.env.STRIPE_SECRET_KEY = "sk_test_verifyswitch";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_verifyswitch";
delete process.env.SHOPPER_CARD_PAYMENTS;

import request from "supertest";
import type { Express } from "express";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;
let storeId: string;
let userId: string;
const suffix = Date.now().toString(36);
const guest = `guest-cardswitch-${suffix}`;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  const reg = await request(app)
    .post("/api/v1/auth/register")
    .send({ email: `verify-cardswitch-${suffix}@example.com`, password: "password123", storeName: "Verify Card Switch", storeSlug: `verify-cardswitch-${suffix}` });
  userId = reg.body.user.id;
  const token = reg.body.accessToken as string;
  storeId = (await request(app).get("/api/v1/users/me/stores").set("Authorization", `Bearer ${token}`)).body[0].id;
  const product = await request(app)
    .post(`/api/v1/stores/${storeId}/products`)
    .set("Authorization", `Bearer ${token}`)
    .send({ title: "Clay Cup", price: 45, stock: 5, category: "kitchen" });
  await request(app).post(`/api/v1/stores/${storeId}/cart/items`).set("X-Guest-Session-Id", guest).send({ productId: product.body.id, quantity: 1 }).expect(200);
});

afterAll(async () => {
  await Product.deleteMany({ storeId });
  await prismaUnscoped.tenant.deleteMany({ where: { id: storeId } });
  await prismaUnscoped.user.deleteMany({ where: { id: userId } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await prismaUnscoped.$disconnect();
});

it("the shop's profile says cards are not available", async () => {
  expect((await request(app).get(`/api/v1/stores/${storeId}`)).body.cardPayments).toBe(false);
});

it("a direct card checkout is refused before anything is saved", async () => {
  const res = await request(app).post(`/api/v1/stores/${storeId}/checkout/session`).set("X-Guest-Session-Id", guest).send({});
  expect(res.status).toBe(503);
  expect(res.body.detail).toMatch(/another way to pay/i);
  expect(await prismaUnscoped.checkoutSession.count({ where: { tenantId: storeId } })).toBe(0);
});

it("plan billing stays available", async () => {
  expect((await request(app).get("/api/v1/plans")).body.billingConfigured).toBe(true);
});
