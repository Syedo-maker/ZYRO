/**
 * Who changed what in a shop, everything it has as a file, deleting it, and answering a customer or an
 * account holder who asks for their data or its deletion (launch plan, phase 8).
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;
let deletionService: typeof import("../../src/modules/stores/deletion.service").deletionService;
const suffix = Date.now().toString(36);
const PASSWORD = "password123";
const sent: { to: string; subject: string; text: string }[] = [];
const userIds: string[] = [];

type Method = "get" | "post" | "put" | "patch" | "delete";
const call = (token: string | null, method: Method, path: string, body?: object) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (token) r = r.set("Authorization", `Bearer ${token}`);
  return body ? r.send(body) : r;
};
async function shop(tag: string) {
  const email = `verify-data-${tag}-${suffix}@example.com`;
  const reg = await call(null, "post", "/auth/register", { email, password: PASSWORD, storeName: `Data ${tag}`, storeSlug: `verify-data-${tag}-${suffix}`, currency: "PKR" });
  userIds.push(reg.body.user.id);
  const token = reg.body.accessToken as string;
  const id = (await call(token, "get", "/users/me/stores")).body[0].id as string;
  await call(token, "patch", `/stores/${id}/payments/settings`, { codEnabled: true });
  const product = (await call(token, "post", `/stores/${id}/products`, { title: `Cup ${tag}`, price: 400, stock: 50, category: "kitchen" })).body.id as string;
  return { id, token, email, product };
}
type Shop = Awaited<ReturnType<typeof shop>>;
async function shopper(tag: string) {
  const email = `verify-data-${tag}-${suffix}@example.com`;
  const reg = await call(null, "post", "/auth/register-customer", { email, password: PASSWORD, name: `Ayesha ${tag}` });
  userIds.push(reg.body.user.id);
  return { id: reg.body.user.id as string, email, token: reg.body.accessToken as string };
}
const confirm = (id: string) => db.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
async function order(s: Shop, by: { token?: string; email: string }, name = "Ayesha Khan") {
  const guest = `guest-data-${suffix}-${Math.random().toString(36).slice(2, 10)}`;
  const as = (r: request.Test) => (by.token ? r.set("Authorization", `Bearer ${by.token}`) : r.set("X-Guest-Session-Id", guest));
  await as(request(app).post(`/api/v1/stores/${s.id}/cart/items`)).send({ productId: s.product, quantity: 1 });
  const placed = await as(request(app).post(`/api/v1/stores/${s.id}/payments/orders`)).send({ name, phone: "03001234567", email: by.email, address: { line1: "12 Mall Road", city: "Lahore", country: "PK" }, method: "cod" });
  expect(placed.status).toBe(201);
  return db.order.findFirstOrThrow({ where: { tenantId: s.id }, orderBy: { createdAt: "desc" } });
}
/** The activity is written after the answer. */
async function activity(s: Shop, contains: string) {
  for (let i = 0; ; i++) {
    const lines = (await call(s.token, "get", `/stores/${s.id}/activity`)).body.data as { who: string; what: string }[];
    if (lines.some((l) => l.what.includes(contains)) || i > 40) return lines;
    await new Promise((r) => setTimeout(r, 50));
  }
}

let A: Shop;
let B: Shop;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  ({ deletionService } = await import("../../src/modules/stores/deletion.service"));
  (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  await (await import("../../src/lib/mongo")).connectMongo();
  A = await shop("a");
  B = await shop("b");
}, 60_000);

afterAll(async () => {
  await Product.deleteMany({ storeId: { $in: [A.id, B.id] } });
  await db.tenant.deleteMany({ where: { ownerId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("who changed what", () => {
  it("writes one sentence for each change that went through, and none for one that did not", async () => {
    expect((await call(A.token, "put", `/stores/${A.id}/tax`, { taxRate: 17, pricesIncludeTax: true })).status).toBe(200);
    expect((await call(A.token, "put", `/stores/${A.id}/tax`, { taxRate: 170, pricesIncludeTax: true })).status).toBe(400);
    expect((await call(B.token, "put", `/stores/${A.id}/tax`, { taxRate: 5, pricesIncludeTax: true })).status).toBe(403);
    const extra = (await call(A.token, "post", `/stores/${A.id}/products`, { title: "Old plate", price: 10, stock: 1, category: "kitchen" })).body.id;
    expect((await call(A.token, "delete", `/stores/${A.id}/products/${extra}`)).status).toBe(204);
    const lines = await activity(A, "deleted the product");
    expect(lines.map((l) => l.what)).toEqual(expect.arrayContaining(["deleted the product Old plate", "added the product Old plate", "set the tax to 17%", "changed the ways to pay"]));
    expect(lines.filter((l) => l.what.startsWith("set the tax"))).toHaveLength(1);
    expect(lines.every((l) => l.who === A.email)).toBe(true);
  });

  it("is the owner's alone, and comes a page at a time", async () => {
    expect((await call(B.token, "get", `/stores/${A.id}/activity`)).status).toBe(403);
    const first = (await call(A.token, "get", `/stores/${A.id}/activity?limit=2`)).body;
    expect(first.more).toBe(true);
    const rest = (await call(A.token, "get", `/stores/${A.id}/activity?limit=100&before=${first.data[1].id}`)).body;
    expect(rest.more).toBe(false);
    expect(rest.data.map((l: { id: string }) => l.id)).not.toContain(first.data[1].id);
  });
});

describe("a customer asks the shop", () => {
  it("for a copy of what it knows, and to be forgotten: the sale stays, the person goes, other shops are untouched", async () => {
    const email = `verify-data-guest-${suffix}@example.com`;
    const placed = await order(A, { email });
    await order(B, { email });
    const customerId = placed.customerId!;
    const path = `/stores/${A.id}/customers/${customerId}`;

    const file = await call(A.token, "get", `${path}/data`);
    expect(file.status).toBe(200);
    expect(file.headers["content-disposition"]).toMatch(/customer-data-.*\.json/);
    expect(file.body.customer.email).toBe(email);
    expect(file.body.orders).toHaveLength(1);
    expect((await call(B.token, "get", `${path}/data`)).status).toBe(403);
    expect((await call(B.token, "get", `/stores/${B.id}/customers/${customerId}/data`)).status).toBe(404);

    // Nobody is forgotten while their parcel still needs an address.
    expect((await call(A.token, "delete", path)).status).toBe(409);
    expect((await call(A.token, "patch", `/stores/${A.id}/orders/${placed.id}/status`, { status: "cancelled" })).status).toBe(200);
    expect((await call(A.token, "delete", path)).status).toBe(204);
    expect((await call(A.token, "get", path)).status).toBe(404);
    const after = await db.order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(after).toMatchObject({ guestEmail: null, customerId: null, shippingName: "Erased on request", shippingAddress: { country: "PK", erased: true } });
    expect(after.total.toString()).toBe(placed.total.toString());
    expect(await db.customer.count({ where: { tenantId: B.id, email } })).toBe(1);
    expect((await activity(A, "personal data")).map((l) => l.what)).toEqual(expect.arrayContaining(["deleted a customer's personal data", `cancelled order #${placed.orderNumber}`]));
  });
});

describe("someone's own account", () => {
  it("gives a copy, with a guest's orders only once the email is confirmed", async () => {
    const email = `verify-data-late-${suffix}@example.com`;
    await order(B, { email }, "Someone Else");
    const reg = await call(null, "post", "/auth/register-customer", { email, password: PASSWORD, name: "Late" });
    userIds.push(reg.body.user.id);
    const token = reg.body.accessToken;
    expect((await call(token, "get", "/users/me/data")).body.orders).toHaveLength(0);

    // An unconfirmed account can be deleted, and takes nothing of the guest with it.
    expect((await call(token, "delete", "/users/me", { password: "not-mine-1" })).status).toBe(400);
    expect((await call(token, "delete", "/users/me", { password: PASSWORD })).status).toBe(204);
    expect(await db.user.count({ where: { email } })).toBe(0);
    expect(await db.customer.count({ where: { tenantId: B.id, email, name: "Someone Else" } })).toBe(1);
  });

  it("is deleted with its orders' personal data in every shop", async () => {
    const me = await shopper("me");
    await confirm(me.id);
    const [one, two] = [await order(A, me), await order(B, me)];
    const copy = (await call(me.token, "get", "/users/me/data")).body;
    expect(copy.orders).toHaveLength(2);
    expect(JSON.stringify(copy)).not.toMatch(/passwordHash|tokenHash/);
    expect((await call(me.token, "delete", "/users/me", { password: PASSWORD })).status).toBe(204);
    for (const o of [one, two]) expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).shippingName).toBe("Erased on request");
    expect((await call(null, "post", "/auth/login", { email: me.email, password: PASSWORD })).status).toBe(401);
  });

  it("is kept while it owns a shop", async () => {
    const refused = await call(A.token, "delete", "/users/me", { password: PASSWORD });
    expect(refused.status).toBe(409);
    expect(refused.body.detail).toContain("Data a");
  });
});

describe("the shop itself", () => {
  it("downloads as one file of valid JSON with every list in it", async () => {
    const file = await call(A.token, "get", `/stores/${A.id}/data`);
    expect(file.status).toBe(200);
    expect(file.body.store.id).toBe(A.id);
    expect(file.body.catalogue.products).toHaveLength(1);
    expect(file.body.orders).toHaveLength(await db.order.count({ where: { tenantId: A.id } }));
    expect(file.body.stockMovements.length).toBeGreaterThan(0);
    expect(file.body.activity.length).toBeGreaterThan(0);
    expect(file.text).not.toMatch(/passwordHash|tokenHash/);
    expect((await call(B.token, "get", `/stores/${A.id}/data`)).status).toBe(403);
  });

  it("is deleted 30 days after its owner asks, unless they change their mind", async () => {
    const path = `/stores/${A.id}/deletion`;
    // The account deleted above left one order waiting.
    expect((await call(A.token, "post", path, { password: PASSWORD })).body.detail).toContain("waiting to be sent");
    await db.order.updateMany({ where: { tenantId: A.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    expect((await call(A.token, "post", path, { password: "not-mine-1" })).status).toBe(400);
    expect((await call(B.token, "post", path, { password: PASSWORD })).status).toBe(403);

    const asked = await call(A.token, "post", path, { password: PASSWORD });
    expect(asked.status).toBe(200);
    const days = (new Date(asked.body.deleteAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect((await call(null, "get", `/stores/${A.id}`)).body.open).toBe(false);
    expect((await call(A.token, "get", "/users/me/stores")).body[0].deleteAt).toBe(asked.body.deleteAt);
    expect((await call(A.token, "put", `/stores/${A.id}/open`, { open: true })).status).toBe(409);
    expect(sent.filter((m) => m.to === A.email && m.subject.includes("will be deleted"))).toHaveLength(1);

    expect((await call(A.token, "delete", path)).status).toBe(204);
    await deletionService.run(new Date(Date.now() + 40 * 86_400_000));
    expect(await db.tenant.count({ where: { id: A.id } })).toBe(1);

    await call(A.token, "post", path, { password: PASSWORD });
    await deletionService.run();
    expect(await db.tenant.count({ where: { id: A.id } })).toBe(1);
    await deletionService.run(new Date(Date.now() + 31 * 86_400_000));
    expect(await db.tenant.count({ where: { id: A.id } })).toBe(0);
    expect(await Product.countDocuments({ storeId: A.id })).toBe(0);
    expect(await db.tenant.count({ where: { id: B.id } })).toBe(1);
    // With the shop gone, the account can go too.
    expect((await call(A.token, "delete", "/users/me", { password: PASSWORD })).status).toBe(204);
  });
});
