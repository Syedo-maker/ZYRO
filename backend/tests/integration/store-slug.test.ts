/**
 * The sign-up form's store address help: whether an address is free (same rules as registering), and a
 * store's short link (/s/your-shop) leading to its id. Both public, both read-only.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
const suffix = Date.now().toString(36);
const slug = `verify-slug-${suffix}`;
let storeId = "";
let userId = "";

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  const reg = await request(app).post("/api/v1/auth/register").send({ email: `verify-slug-${suffix}@example.com`, password: "password123", storeName: "Slug Test", storeSlug: slug });
  expect(reg.status).toBe(201);
  userId = reg.body.user.id;
  storeId = (await request(app).get("/api/v1/users/me/stores").set("Authorization", `Bearer ${reg.body.accessToken}`)).body[0].id;
}, 60_000);

afterAll(async () => {
  await prismaUnscoped.tenant.deleteMany({ where: { id: storeId } });
  await prismaUnscoped.user.deleteMany({ where: { id: userId } });
  await prismaUnscoped.$disconnect();
});

const check = (s: string) => request(app).get(`/api/v1/stores/slug-availability?slug=${encodeURIComponent(s)}`);

describe("is this address free?", () => {
  it("a new address is available, without signing in", async () => {
    const res = await check(`verify-free-${suffix}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ slug: `verify-free-${suffix}`, available: true });
  });

  it("an address a store already has is taken", async () => {
    expect((await check(slug)).body).toEqual({ slug, available: false, reason: "taken" });
  });

  it.each([["too short", "ab"], ["upper case", "My-Shop"], ["a space", "my shop"], ["a slash", "a/b"], ["empty", ""], ["a reserved demo prefix", "demo-scout-mine"]])(
    "%s is not a usable address",
    async (_label, s) => {
      expect((await check(s)).body).toMatchObject({ available: false, reason: "invalid" });
    },
  );

  it("changes nothing: registering with a taken address is still refused", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ email: `verify-slug2-${suffix}@example.com`, password: "password123", storeName: "Another", storeSlug: slug });
    expect(res.status).toBe(409);
  });
});

describe("the short link", () => {
  it("leads from the address to the store", async () => {
    const res = await request(app).get(`/api/v1/stores/by-slug/${slug}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: storeId });
  });

  it("an unknown or malformed address is not found", async () => {
    expect((await request(app).get(`/api/v1/stores/by-slug/verify-nobody-${suffix}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/stores/by-slug/BAD..slug`)).status).toBe(404);
  });
});
