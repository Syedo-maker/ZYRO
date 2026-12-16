/**
 * Saving a product with tags and meta fields (Prompt 12, Task 1). A shop owner saw "Could not save this
 * product" for tags "badminton ,shuttlecock ,sports", meta title "yo yo honey singh" and meta
 * description "sports". Those values were never the problem: the shop had no category yet, and the API
 * answered with raw validation output the form could not show. A refusal now names the field and the
 * limit in plain words, and the reported values save, on a new product and on an edit.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;
let Category: typeof import("../../src/models/Category.model").Category;

const suffix = Date.now().toString(36);
const created = { tenantIds: [] as string[], userIds: [] as string[] };
let token = "";
let storeId = "";
let categoryId = "";

async function api(method: string, p: string, opts: { token?: string; body?: unknown } = {}) {
  let req = (request(app) as any)[method.toLowerCase()](`/api/v1${p}`).set("Content-Type", "application/json");
  if (opts.token) req = req.set("Authorization", `Bearer ${opts.token}`);
  const res = await (opts.body === undefined ? req : req.send(JSON.stringify(opts.body)));
  return { status: res.status as number, json: res.body };
}

// What the product form sends for the reported input: it splits the tags on commas and trims each one.
const reported = {
  tags: "badminton ,shuttlecock ,sports".split(",").map((t) => t.trim()).filter(Boolean),
  seoTitle: "yo yo honey singh",
  seoDescription: "sports",
};
const body = (over: Record<string, unknown>) => ({ title: "Badminton Racket", actualPrice: 1500, stock: 3, categoryId, ...over });

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  ({ Category } = await import("../../src/models/Category.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  const reg = await api("POST", "/auth/register", {
    body: { email: `verify-save-${suffix}@example.com`, password: "password123", storeName: "Save", storeSlug: `verify-save-${suffix}`, currency: "PKR" },
  });
  expect(reg.status).toBe(201);
  token = reg.json.accessToken;
  storeId = (await api("GET", "/users/me/stores", { token })).json[0].id;
  created.tenantIds.push(storeId);
  created.userIds.push(reg.json.user.id);
}, 120_000);

afterAll(async () => {
  await Product.deleteMany({ storeId: { $in: created.tenantIds } });
  await Category.deleteMany({ storeId: { $in: created.tenantIds } });
  for (const t of created.tenantIds) await prismaUnscoped.tenant.deleteMany({ where: { id: t } });
  for (const u of created.userIds) await prismaUnscoped.user.deleteMany({ where: { id: u } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await prismaUnscoped.$disconnect();
});

describe("a shop with no category yet", () => {
  it("is told to choose a category, in plain words", async () => {
    const res = await api("POST", `/stores/${storeId}/products`, { token, body: body({ ...reported, categoryId: "" }) });
    expect(res.status).toBe(400);
    expect(res.json.detail).toMatch(/choose a category/i);
    expect(res.json.detail).not.toMatch(/^\s*\[/);
  });
});

describe("the reported tags and meta fields", () => {
  beforeAll(async () => {
    categoryId = (await api("POST", `/stores/${storeId}/categories`, { token, body: { name: "Sports" } })).json.id;
  });

  it("save on a new product, without the stray spaces", async () => {
    const res = await api("POST", `/stores/${storeId}/products`, { token, body: body(reported) });
    expect(res.status).toBe(201);
    expect(res.json.tags).toEqual(["badminton", "shuttlecock", "sports"]);
    expect(res.json.seoTitle).toBe("yo yo honey singh");
    expect(res.json.seoDescription).toBe("sports");
  });

  it("save on an edit, and spaces sent by another caller are trimmed too", async () => {
    const made = await api("POST", `/stores/${storeId}/products`, { token, body: body({ title: "Shuttlecocks" }) });
    const res = await api("PUT", `/stores/${storeId}/products/${made.json.id}`, {
      token,
      body: body({ title: "Shuttlecocks", tags: ["badminton ", " shuttlecock", " sports "], seoTitle: " yo yo honey singh ", seoDescription: "sports" }),
    });
    expect(res.status).toBe(200);
    expect(res.json.tags).toEqual(["badminton", "shuttlecock", "sports"]);
    expect(res.json.seoTitle).toBe("yo yo honey singh");
  });

  it.each([
    ["Urdu, emoji and symbols", { tags: ["کرکٹ", "🏸 game", "#sale!", "50% off"], seoTitle: "بہترین ریکٹ", seoDescription: "کھیلوں کا سامان" }],
    ["values exactly at the limits", { tags: Array.from({ length: 10 }, (_, i) => `${"t".repeat(29)}${i}`), seoTitle: "m".repeat(70), seoDescription: "d".repeat(160) }],
    ["no tags and no meta fields", { tags: [] }],
  ])("save with %s", async (_name, over) => {
    const res = await api("POST", `/stores/${storeId}/products`, { token, body: body(over) });
    expect(res.status).toBe(201);
  });
});

describe("a real problem names the field and the limit", () => {
  it.each([
    ["11 tags", { tags: Array.from({ length: 11 }, (_, i) => `tag${i}`) }, /at most 10 tags/i],
    ["a 31-letter tag", { tags: ["a".repeat(31)] }, /tag.*at most 30 characters/i],
    ["a 71-character meta title", { seoTitle: "m".repeat(71) }, /meta title.*at most 70 characters/i],
    ["a 161-character meta description", { seoDescription: "d".repeat(161) }, /meta description.*at most 160 characters/i],
    ["an image address that is not a web address", { images: ["/uploads/a.png"] }, /image/i],
  ])("%s", async (_name, over, message) => {
    const res = await api("POST", `/stores/${storeId}/products`, { token, body: body(over) });
    expect(res.status).toBe(400);
    expect(res.json.detail).toMatch(message);
    expect(res.json.detail).not.toMatch(/^\s*\[/);
  });
});
