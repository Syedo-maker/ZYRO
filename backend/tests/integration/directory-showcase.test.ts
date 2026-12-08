/**
 * The one exception to "demo stores are never in the shop directory": the showcase demo store
 * (DIRECTORY_SHOWCASE_DEMO_SLUG, by default demo-scout-video-showcase; lib/demo.ts). Only that store
 * is listed, it is marked as a demo, and it always comes after every real shop. Every other demo
 * store stays out, as before.
 */
const suffix = Date.now().toString(36);
const SHOWCASE = `demo-scout-verify-showcase-${suffix}`;
process.env.DIRECTORY_SHOWCASE_DEMO_SLUG = SHOWCASE;
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;
const created = { tenantIds: [] as string[], userIds: [] as string[] };

async function demoStore(slug: string, name: string, products = ["Clay Cup", "Copper Kettle", "Steel Pot"], domain = "demo.zyro.local") {
  const user = await prismaUnscoped.user.create({ data: { email: `${slug}@${domain}`, passwordHash: "x" } });
  const tenant = await prismaUnscoped.tenant.create({ data: { name, slug, ownerId: user.id, currency: "PKR", listedInDirectory: true } });
  created.userIds.push(user.id);
  created.tenantIds.push(tenant.id);
  // The directory lists a shop once it has three products.
  for (const title of products) {
    await new Product({ storeId: tenant.id, title, category: "Kitchen", actualPrice: 500, salePrice: 500 }).save();
  }
  return tenant;
}
const REAL = `e2e-verify-real-${suffix}`;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  // The showcase has more products than the real shop, and still comes after it.
  await demoStore(SHOWCASE, `Demo showcase ${suffix}`, ["Clay Cup", "Copper Kettle", "Steel Pot", "Tea Tray", "Spice Box", "Jug"]);
  await demoStore(`demo-scout-verify-other-${suffix}`, `Demo other ${suffix}`);
  await demoStore(REAL, `Real shop ${suffix}`, ["Clay Cup", "Copper Kettle", "Steel Pot"], "example.com");
}, 60_000);

afterAll(async () => {
  await Product.deleteMany({ storeId: { $in: created.tenantIds } });
  for (const id of created.tenantIds) await prismaUnscoped.tenant.deleteMany({ where: { id } });
  for (const id of created.userIds) await prismaUnscoped.user.deleteMany({ where: { id } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await prismaUnscoped.$disconnect();
  process.env.DIRECTORY_SHOWCASE_DEMO_SLUG = "";
});

const listed = async (q?: string) => {
  const res = await request(app).get(`/api/v1/stores${q ? `?q=${encodeURIComponent(q)}` : "?limit=60"}`);
  expect(res.status).toBe(200);
  return (res.body.stores as { slug: string }[]).map((s) => s.slug);
};

describe("the shop directory and the walkthrough videos' showcase store", () => {
  it("lists the named demo store", async () => {
    expect(await listed()).toContain(SHOWCASE);
  });

  it("never lists any other demo store", async () => {
    expect((await listed()).filter((s) => s.startsWith("demo-scout-") && s !== SHOWCASE)).toEqual([]);
  });

  it("marks the showcase as a demo, never a real shop, and lists it after every real shop", async () => {
    const res = await request(app).get("/api/v1/stores?limit=60");
    const stores = res.body.stores as { slug: string; demo: boolean }[];
    const showcase = stores.findIndex((s) => s.slug === SHOWCASE);
    const real = stores.findIndex((s) => s.slug === REAL);
    expect(stores[showcase].demo).toBe(true);
    expect(stores[real].demo).toBe(false);
    expect(stores.filter((s) => s.demo).map((s) => s.slug)).toEqual([SHOWCASE]);
    expect(real).toBeLessThan(showcase);
    expect(stores.slice(showcase + 1).every((s) => s.demo)).toBe(true);
  });

  it("finds it by search like any shop, and the search still leaves other demo stores out", async () => {
    expect(await listed(`showcase ${suffix}`)).toEqual([SHOWCASE]);
    expect(await listed(`other ${suffix}`)).toEqual([]);
  });
});
