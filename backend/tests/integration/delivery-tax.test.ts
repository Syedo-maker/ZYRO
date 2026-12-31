/**
 * Launch phase 4, against real Postgres, MongoDB and Redis: delivery by city with free delivery above an
 * amount, tax added to prices or already inside them, addresses kept by signed-in shoppers, and shops
 * opened by their short name.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";
import { calculateTotals } from "../../src/modules/commerce/pricing.service";
import { areasFor, cityKey, deliveryCost } from "../../src/modules/shipping/delivery";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-${tag}-${suffix}@mail.zyro-tests.pk`;
const call = async (method: "get" | "post" | "put" | "patch" | "delete", path: string, opts: { token?: string; guest?: string; body?: unknown } = {}) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (opts.token) r = r.set("Authorization", `Bearer ${opts.token}`);
  if (opts.guest) r = r.set("X-Guest-Session-Id", opts.guest);
  const res = await (opts.body === undefined ? r : r.send(opts.body as object));
  return { status: res.status, body: res.body };
};

let id: string;
let token: string;
let mug: string;
let shopper: string;
const slug = `e2e-tax-${suffix}`;
const own = (method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: unknown) => call(method, `/stores/${id}${path}`, { token, body });
let turn = 0;
/** A new guest with this many mugs in the cart. */
async function buyer(quantity = 1, as?: string) {
  const who = as ? { token: as } : { guest: `guest-session-${suffix}-${String(++turn).padStart(4, "0")}` };
  await call("post", `/stores/${id}/cart/items`, { ...who, body: { productId: mug, quantity } });
  return {
    quote: async (body: object) => (await call("post", `/stores/${id}/checkout/quote`, { ...who, body })).body,
    order: (city: string, extra: object = {}) =>
      call("post", `/stores/${id}/payments/orders`, { ...who, body: { method: "cod", name: "Ayesha Khan", phone: "03001234567", address: { line1: "12 Mall Road", city, country: "PK" }, ...extra } }),
  };
}

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  await (await import("../../src/lib/mongo")).connectMongo();
  token = (await call("post", "/auth/register", { body: { email: mail("tax"), password: "password123", storeName: "Tax shop", storeSlug: slug, currency: "PKR" } })).body.accessToken;
  id = (await call("get", "/users/me/stores", { token })).body[0].id;
  await own("patch", "/payments/settings", { codEnabled: true });
  mug = (await own("post", "/products", { title: "Mug", category: "Kitchen", actualPrice: 1160, stock: 200 })).body.id;
  shopper = (await call("post", "/auth/register-customer", { body: { email: mail("shopper"), password: "password123" } })).body.accessToken;
});

afterAll(async () => {
  await (await import("../../src/models/Product.model")).Product.deleteMany({ storeId: id });
  await db.tenant.deleteMany({ where: { id } });
  await db.user.deleteMany({ where: { email: { endsWith: `${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("the rules on their own", () => {
  it("reads a city however it is typed", () => {
    expect(["Lahore", " LAHORE ", "Lhr", "Lahore Cantt", "lahore city"].map(cityKey)).toEqual(Array(5).fill("lahore"));
    expect(cityKey("D.G. Khan")).toBe(cityKey("d g  khan"));
    expect(cityKey("City")).toBe("city");
  });

  it("puts an area that names the city before those that name none", () => {
    const lahore = { id: "l", cities: ["Lahore"] };
    const rest = { id: "r", cities: [] };
    expect(areasFor([rest, lahore], "lhr")).toEqual([lahore]);
    expect(areasFor([rest, lahore], "Quetta")).toEqual([rest]);
    expect(areasFor([lahore], "Quetta")).toEqual([]);
    expect([999.99, 1000].map((goods) => deliveryCost({ rateAmount: 200, freeAbove: 1000 }, goods))).toEqual([200, 0]);
    expect(deliveryCost({ rateAmount: 200, freeAbove: null }, 1e6)).toBe(200);
  });

  it("adds the tax, or finds the tax already inside the price", () => {
    const lines = [{ unitPrice: 1160, quantity: 1, taxable: true }];
    expect(calculateTotals({ lines, taxRatePercent: 16 })).toMatchObject({ taxAmount: "185.60", total: "1345.60" });
    expect(calculateTotals({ lines, taxRatePercent: 16, taxIncluded: true })).toMatchObject({ taxAmount: "160.00", total: "1160.00", taxIncluded: true });
    expect(calculateTotals({ lines: [...lines, { unitPrice: 500, quantity: 1, taxable: false }], discount: { type: "PERCENTAGE", value: 50 }, taxRatePercent: 16, taxIncluded: true })).toMatchObject({ taxAmount: "80.00", total: "830.00" });
  });
});

describe("delivery by city", () => {
  let lahore: string;
  let express: string;

  it("is free everywhere until the shop adds an area", async () => {
    const b = await buyer();
    expect((await b.quote({ city: "Quetta" })).delivery).toEqual({ delivers: true, options: [], chosenId: null });
    expect((await b.order("Quetta")).body.total).toBe(1160);
  });

  it("offers the areas that cover the city, and says when none does", async () => {
    lahore = (await own("post", "/shipping-zones", { name: "Lahore", cities: ["Lahore", "lhr", "Kasur"], rateAmount: 150, freeAbove: 3000, minDays: 1, maxDays: 2 })).body.id;
    expect((await own("get", "/shipping-zones")).body[0]).toMatchObject({ cities: ["lhr", "Kasur"], freeAbove: 3000, minDays: 1, maxDays: 2 });
    const b = await buyer();
    expect(await b.quote({ city: "Lahore" })).toMatchObject({ shippingAmount: 150, total: 1310, delivery: { delivers: true, chosenId: lahore } });
    expect((await b.quote({ city: "Karachi" })).delivery).toEqual({ delivers: false, options: [], chosenId: null });
    // Before a city is typed the total is without delivery, and every area is listed.
    expect(await b.quote({})).toMatchObject({ shippingAmount: 0, delivery: { delivers: true, chosenId: null, options: [{ id: lahore }] } });
    const refused = await b.order("Karachi");
    expect([refused.status, refused.body.detail]).toEqual([400, "This shop does not deliver to Karachi"]);
  });

  it("is never skipped, nor swapped for a cheaper area", async () => {
    const elsewhere = (await own("post", "/shipping-zones", { name: "Rest of Pakistan", rateAmount: 300 })).body.id;
    express = (await own("post", "/shipping-zones", { name: "Lahore same day", cities: ["Lahore"], rateAmount: 400, minDays: 0, maxDays: 0 })).body.id;
    const b = await buyer();
    expect((await b.order("Lahore")).body.detail).toBe("Choose a delivery option");
    expect((await b.order("Quetta", { shippingZoneId: lahore })).body.detail).toBe("Choose a delivery option");
    expect((await b.order("Quetta", { shippingZoneId: "nothing" })).status).toBe(404);
    expect((await b.quote({ city: "Quetta" })).delivery.chosenId).toBe(elsewhere);
    const placed = await b.order("Quetta");
    expect(placed.body.total).toBe(1460);
    const order = (await own("get", `/orders/${placed.body.orderId}`)).body;
    expect(order).toMatchObject({ shippingMethod: "Rest of Pakistan", deliveryMinDays: null, shippingAmount: 300, taxIncluded: false });
  });

  it("is free from the amount the shop set, after a discount", async () => {
    await own("post", "/discount-codes", { code: "HALF", type: "percentage", value: 50 });
    const b = await buyer(3);
    expect((await b.quote({ city: "Lahore", shippingZoneId: lahore })).shippingAmount).toBe(0);
    expect((await b.quote({ city: "Lahore", shippingZoneId: lahore, discountCode: "HALF" })).shippingAmount).toBe(150);
    const placed = await b.order("Lahore", { shippingZoneId: express });
    expect(placed.body.total).toBe(3880);
    expect((await call("get", `/track/${placed.body.trackingToken}`)).body).toMatchObject({ deliveryMinDays: 0, deliveryMaxDays: 0 });
  });

  it("refuses an order whose total is no longer the one on screen", async () => {
    const b = await buyer();
    await own("put", `/shipping-zones/${lahore}`, { name: "Lahore", cities: ["Lahore"], rateAmount: 180 });
    const stale = await b.order("Lahore", { shippingZoneId: lahore, expectedTotal: 1310 });
    expect([stale.status, stale.body.detail]).toEqual([409, "The total has changed to Rs 1,340.00. Check your order and try again."]);
    expect((await b.order("Lahore", { shippingZoneId: lahore, expectedTotal: 1340 })).status).toBe(201);
  });

  it("keeps an area's rules sensible", async () => {
    for (const wrong of [{ minDays: 5, maxDays: 2 }, { rateAmount: -1 }, { freeAbove: -5 }]) {
      expect((await own("post", "/shipping-zones", { name: "X", rateAmount: 1, ...wrong })).status).toBe(400);
    }
  });
});

describe("tax", () => {
  const tax = (taxRate: number, pricesIncludeTax: boolean) => own("put", "/tax", { taxRate, pricesIncludeTax });

  it("is the owner's to set", async () => {
    expect((await own("get", "/tax")).body).toEqual({ taxRate: 0, pricesIncludeTax: false });
    expect((await call("put", `/stores/${id}/tax`, { token: shopper, body: { taxRate: 5, pricesIncludeTax: true } })).status).toBe(403);
    expect((await tax(101, true)).status).toBe(400);
    expect((await tax(16, true)).body).toEqual({ taxRate: 16, pricesIncludeTax: true });
  });

  it("inside the prices is shown and never added, not on a refund either", async () => {
    const b = await buyer(2);
    expect(await b.quote({ city: "Quetta" })).toMatchObject({ subtotal: 2320, taxAmount: 320, taxIncluded: true, total: 2620 });
    const { orderId, total } = (await b.order("Quetta")).body;
    expect(total).toBe(2620);
    expect((await own("post", `/payments/cod/orders/${orderId}/outcome`, { outcome: "collected", amount: 2620 })).status).toBeLessThan(300);
    const order = (await own("get", `/orders/${orderId}`)).body;
    expect(order).toMatchObject({ taxAmount: 320, taxIncluded: true });
    const refund = await own("post", `/orders/${orderId}/refund`, { items: [{ orderItemId: order.items[0].id, quantity: 1 }] });
    expect([refund.status, refund.body.detail]).toEqual([200, undefined]);
    expect(refund.body.refundedAmount).toBe(1160);
  });

  it("is the same at the register, and an order keeps the tax it was sold with", async () => {
    const quote = (await own("post", "/pos/quote", { items: [{ productId: mug, quantity: 1 }] })).body;
    expect(quote).toMatchObject({ total: 1160, taxAmount: 160, taxIncluded: true });
    await tax(16, false);
    expect((await own("post", "/pos/quote", { items: [{ productId: mug, quantity: 1 }] })).body).toMatchObject({ total: 1345.6, taxIncluded: false });
    const orders = (await own("get", "/orders")).body.data;
    expect(orders[0].taxIncluded).toBe(true);
    await tax(0, false);
  });
});

describe("kept addresses", () => {
  const kept = () => call("get", "/users/me/addresses", { token: shopper });

  it("are kept only when asked, once each, last used first", async () => {
    await (await buyer(1, shopper)).order("Quetta");
    expect((await kept()).body).toEqual([]);
    await (await buyer(1, shopper)).order("Quetta", { saveAddress: true });
    await (await buyer(1, shopper)).order("Multan", { saveAddress: true });
    await (await buyer(1, shopper)).order("quetta", { saveAddress: true, address: { line1: "12, Mall road", city: "quetta", country: "PK", postalCode: "87300" } });
    expect((await kept()).body.map((a: any) => [a.city, a.postalCode])).toEqual([["quetta", "87300"], ["Multan", null]]);
  });

  it("belong to one person", async () => {
    const [first] = (await kept()).body;
    expect((await call("get", "/users/me/addresses", { token })).body).toEqual([]);
    expect((await call("delete", `/users/me/addresses/${first.id}`, { token })).status).toBe(404);
    expect((await call("delete", `/users/me/addresses/${first.id}`, { token: shopper })).status).toBe(204);
    expect((await kept()).body).toHaveLength(1);
    expect((await call("get", "/users/me/addresses")).status).toBe(401);
  });
});

it("opens a shop by its short name", async () => {
  expect((await call("get", `/stores/${slug}`)).body).toMatchObject({ id, slug });
  expect((await call("get", "/stores/no-such-shop-here")).status).toBe(404);
  const preview = await request(app).get("/api/v1/seo/preview").query({ path: `/store/${slug}/products/${mug}` });
  if (preview.status === 200) expect(preview.text).toContain("Mug | Tax shop");
});
