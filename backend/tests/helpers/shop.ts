import request from "supertest";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";

/**
 * A real shop to test against: `useTestApp()` once at the top of the file, then `makeShop` and `makeProduct`.
 * Everything made here is removed when the file is done.
 */
process.env.RATE_LIMIT_ENABLED = "false";

let app: Express;
let db: PrismaClient;
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const shops: string[] = [];

export interface TestShop {
  token: string;
  storeId: string;
  slug: string;
  email: string;
}

export const testMail = (tag: string) => `e2e-${tag}-${suffix}@mail.zyro-tests.pk`;
export const testDb = () => db;

export async function api(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, opts: { token?: string; guest?: string; body?: unknown } = {}) {
  const r = request(app)[method.toLowerCase() as "get"](`/api/v1${path}`);
  if (opts.token) r.set("Authorization", `Bearer ${opts.token}`);
  if (opts.guest) r.set("X-Guest-Session-Id", opts.guest);
  const res = await (opts.body === undefined ? r : r.send(opts.body as object));
  return { status: res.status, json: res.body, text: res.text, headers: res.headers };
}

export function useTestApp() {
  beforeAll(async () => {
    ({ app } = await import("../../src/app"));
    db = (await import("../../src/lib/prisma")).prismaUnscoped as unknown as PrismaClient;
    await (await import("../../src/lib/mongo")).connectMongo();
  }, 60_000);
  afterAll(async () => {
    await (await import("../../src/models/Product.model")).Product.deleteMany({ storeId: { $in: shops } });
    await (await import("../../src/models/Collection.model")).Collection.deleteMany({ storeId: { $in: shops } });
    await db.tenant.deleteMany({ where: { id: { in: shops } } });
    await db.user.deleteMany({ where: { email: { endsWith: `-${suffix}@mail.zyro-tests.pk` } } });
    await (await import("../../src/lib/redis")).closeRedis();
    await (await import("mongoose")).default.disconnect();
    await db.$disconnect();
  });
}

/** An open shop in rupees on the Business plan, with its owner logged in. `delivery` is one price for every city. */
export async function makeShop(tag: string, opts: { taxRate?: string; codEnabled?: boolean; delivery?: number } = {}): Promise<TestShop> {
  const email = testMail(tag);
  const slug = `e2e-${tag}-${suffix}`;
  const token = (await api("POST", "/auth/register", { body: { email, password: "password123", storeName: `Shop ${tag}`, storeSlug: slug, currency: "PKR" } })).json.accessToken as string;
  const storeId = (await api("GET", "/users/me/stores", { token })).json[0].id as string;
  shops.push(storeId);
  await db.tenant.update({ where: { id: storeId }, data: { plan: "BUSINESS", planExpiresAt: new Date(Date.now() + 365 * 86_400_000), taxRate: opts.taxRate ?? "0" } });
  if (opts.codEnabled) await api("PATCH", `/stores/${storeId}/payments/settings`, { token, body: { codEnabled: true } });
  if (opts.delivery !== undefined) await db.shippingZone.create({ data: { tenantId: storeId, name: "Everywhere", region: "PK", rateAmount: opts.delivery } });
  return { token, storeId, slug, email };
}

export async function makeProduct(shop: TestShop, p: { title: string; price: number; stock: number; category?: string }): Promise<string> {
  const res = await api("POST", `/stores/${shop.storeId}/products`, { token: shop.token, body: { category: "Things", ...p } });
  if (res.status !== 201) throw new Error(`Could not add ${p.title}: ${res.text}`);
  return res.json.id;
}
