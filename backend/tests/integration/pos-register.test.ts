/** The register at more than one location, sales it made while offline, and receipts by email (launch plan, phase 7). */
import { randomUUID } from "node:crypto";
import { api, makeProduct, makeShop, testDb, useTestApp, type TestShop } from "../helpers/shop";
import { offlineQuote } from "../../../frontend/src/lib/offlinePricing";

useTestApp();

let shop: TestShop;
let other: TestShop;
let tea: string;
let owner: string;
let warehouse: string;
let main: string;
const pos = (method: "GET" | "POST", path: string, body?: unknown, as = shop) => api(method, `/stores/${shop.storeId}/pos${path}`, { token: as.token, body });
const stockOf = async (id: string, locationId = main) => (await testDb().inventoryLevel.findFirst({ where: { variantId: id, locationId } }))?.quantity ?? 0;

let shift: { id: string };
const sale = (over: Record<string, unknown> = {}) => ({
  clientRequestId: `sale-${randomUUID()}`,
  shiftId: shift.id,
  soldAt: new Date().toISOString(),
  cashierUserId: owner,
  items: [{ productId: tea, variantId: tea, title: "Tea", unitPrice: 200, quantity: 2, taxable: true }],
  discountAmount: 0,
  taxRate: 0,
  taxIncluded: false,
  total: 400,
  tendered: 500,
  ...over,
});

beforeAll(async () => {
  shop = await makeShop("register");
  other = await makeShop("register-other");
  tea = await makeProduct(shop, { title: "Tea", price: 200, stock: 5, category: "Tea" });
  owner = (await testDb().tenant.findUniqueOrThrow({ where: { id: shop.storeId } })).ownerId;
  main = (await testDb().location.findFirstOrThrow({ where: { tenantId: shop.storeId, isDefault: true } })).id;
  warehouse = (await api("POST", `/stores/${shop.storeId}/locations`, { token: shop.token, body: { name: "Market stall" } })).json.id;
  await api("POST", `/stores/${shop.storeId}/stock/transfer`, { token: shop.token, body: { fromLocationId: main, toLocationId: warehouse, items: [{ productId: tea, quantity: 1 }] } });
  shift = (await pos("POST", "/shift/open", { openingFloat: 100 })).json;
}, 60_000);

describe("a register at another location", () => {
  it("has its own shift, stock and sales", async () => {
    expect((await pos("GET", "/session")).json.locations.map((l: { name: string }) => l.name)).toEqual(["Main Store", "Market stall"]);
    expect((await pos("GET", `/shift?locationId=${warehouse}`)).json).toBeNull();
    const stall = (await pos("POST", "/shift/open", { openingFloat: 0, locationId: warehouse })).json;
    expect(stall).toMatchObject({ locationId: warehouse, status: "open" });
    expect((await pos("GET", `/products?locationId=${warehouse}`)).json[0].stock).toBe(1);

    const body = { items: [{ productId: tea, quantity: 2 }], payments: [{ method: "cash", amount: 400 }], locationId: warehouse };
    expect((await pos("POST", "/sales", body)).status).toBe(409);
    const sold = await pos("POST", "/sales", { ...body, items: [{ productId: tea, quantity: 1 }], payments: [{ method: "cash", amount: 200 }] });
    expect(sold.json).toMatchObject({ shiftId: stall.id });
    expect([await stockOf(tea, warehouse), await stockOf(tea)]).toEqual([0, 4]);

    const closed = (await pos("POST", "/shift/close", { countedCash: 200, locationId: warehouse })).json;
    expect(closed).toMatchObject({ id: stall.id, variance: 0 });
    expect((await pos("GET", "/shift")).json.id).toBe(shift.id);
  });

  it("must be one of the shop's own", async () => {
    const theirs = (await testDb().location.findFirstOrThrow({ where: { tenantId: other.storeId } })).id;
    expect((await pos("GET", `/shift?locationId=${theirs}`)).status).toBe(404);
    expect((await pos("POST", "/shift/open", { openingFloat: 0, locationId: theirs })).status).toBe(404);
  });
});

describe("a sale made while offline", () => {
  it("arrives once, however often it is sent, at the time it was made", async () => {
    const soldAt = new Date(Date.now() - 1000).toISOString();
    const body = sale({ soldAt });
    const answers = await Promise.all([1, 2, 3].map(() => pos("POST", "/offline-sales", body)));
    expect(answers.map((a) => a.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(answers.map((a) => a.json.id)).size).toBe(1);
    expect(answers[0].json).toMatchObject({ total: 400, changeDue: 100, shiftId: shift.id, tags: ["offline"], status: "completed" });
    expect(new Date(answers[0].json.createdAt).getTime()).toBeGreaterThanOrEqual(new Date(soldAt).getTime());
    expect(await stockOf(tea)).toBe(2);
    const found = (await pos("GET", `/sales?q=${body.clientRequestId.slice(-6).toUpperCase()}`)).json.data;
    expect(found.map((s: { id: string }) => s.id)).toEqual([answers[0].json.id]);
  });

  it("is the same sale when the first try had reached ZYRO after all", async () => {
    const clientRequestId = `sale-${randomUUID()}`;
    const online = await pos("POST", "/sales", { items: [{ productId: tea, quantity: 1 }], payments: [{ method: "cash", amount: 200 }], clientRequestId });
    const again = await pos("POST", "/offline-sales", sale({ clientRequestId, items: [{ productId: tea, variantId: tea, title: "Tea", unitPrice: 200, quantity: 1, taxable: true }], total: 200 }));
    expect([again.status, again.json.id]).toEqual([200, online.json.id]);
    expect(await stockOf(tea)).toBe(1);
  });

  it("is recorded even when the count says there was not enough, and the history says so", async () => {
    const res = await pos("POST", "/offline-sales", sale());
    expect(res.status).toBe(201);
    expect(await stockOf(tea)).toBe(0);
    const moves = await testDb().stockMovement.findMany({ where: { variantId: tea, locationId: main }, orderBy: { createdAt: "asc" } });
    expect(moves.reduce((n, m) => n + m.quantityChange, 0)).toBe(0);
    expect(moves.filter((m) => m.reason === "offline_sale").map((m) => m.quantityChange)).toEqual([1]);
  });

  it("is tagged when it was sold for less than the shop's price", async () => {
    const res = await pos("POST", "/offline-sales", sale({ items: [{ productId: tea, variantId: tea, title: "Tea", unitPrice: 50, quantity: 1, taxable: true }], total: 50, tendered: 50 }));
    expect(res.json.tags).toEqual(["offline", "check price"]);
  });

  it("is refused when its sums are wrong, or it is not this shop's", async () => {
    expect((await pos("POST", "/offline-sales", sale({ total: 390 }))).status).toBe(400);
    expect((await pos("POST", "/offline-sales", sale({ tendered: 100 }))).status).toBe(400);
    expect((await pos("POST", "/offline-sales", sale(), other)).status).toBe(403);
    const theirs = (await api("POST", `/stores/${other.storeId}/pos/shift/open`, { token: other.token, body: { openingFloat: 0 } })).json.id;
    expect((await pos("POST", "/offline-sales", sale({ shiftId: theirs }))).status).toBe(404);
  });

  it("adds its cash to a shift that was counted in the meantime", async () => {
    const before = (await pos("GET", "/shift")).json.expectedCash;
    const closed = (await pos("POST", "/shift/close", { countedCash: before + 400 })).json;
    expect(closed.variance).toBe(400);
    expect((await pos("POST", "/offline-sales", sale())).status).toBe(201);
    const after = await testDb().posShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect([Number(after.expectedCash), Number(after.variance)]).toEqual([before + 400, 0]);
  });
});

describe("what a register keeps for when the internet drops", () => {
  it("prices a cart exactly as ZYRO does, whatever the discount and tax", async () => {
    await testDb().tenant.update({ where: { id: shop.storeId }, data: { taxRate: "17.5" } });
    const cup = await makeProduct(shop, { title: "Cup", price: 333.33, stock: 50, category: "Cups" });
    await api("POST", `/stores/${shop.storeId}/stock/adjust`, { token: shop.token, body: { reason: "count", items: [{ productId: tea, set: 50 }] } });
    const discount = (body: Record<string, unknown>) => api("POST", `/stores/${shop.storeId}/discount-codes`, { token: shop.token, body: { automatic: true, ...body } });
    expect((await discount({ code: "SEVEN", type: "percentage", value: 7, minSubtotal: 500 })).json).toMatchObject({ code: "SEVEN" });
    expect((await discount({ code: "3FOR2", type: "buy_x_get_y", buyQuantity: 2, getQuantity: 1, productIds: [cup] })).json).toMatchObject({ code: "3FOR2" });

    for (const pricesIncludeTax of [false, true]) {
      await testDb().tenant.update({ where: { id: shop.storeId }, data: { pricesIncludeTax } });
      const kept = (await pos("GET", "/offline")).json;
      expect(kept.discounts.map((d: { name: string }) => d.name)).toEqual(["SEVEN", "3FOR2"]);
      for (const [teas, cups, manual] of [[1, 0, null], [3, 1, null], [1, 3, null], [2, 7, null], [1, 2, { type: "percentage", value: 12.5 }], [2, 0, { type: "fixed", value: 33.33 }]] as const) {
        const items = [...(teas ? [{ productId: tea, variantId: tea, quantity: teas }] : []), ...(cups ? [{ productId: cup, variantId: cup, quantity: cups }] : [])];
        const theirs = (await pos("POST", "/quote", { items, discount: manual })).json;
        const ours = offlineQuote({ ...kept, currency: "PKR" }, items.map((i) => ({ ...i, title: "", unitPrice: null })), manual);
        for (const key of ["subtotal", "discountAmount", "discountCode", "discountId", "discountPercent", "taxAmount", "total"] as const) expect({ teas, cups, key, value: ours[key] }).toEqual({ teas, cups, key, value: theirs[key] });
      }
    }
  });
});

describe("a receipt", () => {
  it("goes to the address the customer gives, once", async () => {
    const { id } = (await testDb().order.findFirstOrThrow({ where: { tenantId: shop.storeId } }));
    const send = (email: string, as = shop) => pos("POST", `/sales/${id}/receipt`, { email }, as);
    expect((await send("Buyer@mail.zyro-tests.pk")).status).toBe(204);
    expect((await send("buyer@mail.zyro-tests.pk")).status).toBe(204);
    expect((await send("not an address")).status).toBe(400);
    expect((await send("a@example.com")).status).toBe(400);
    expect((await send("buyer@mail.zyro-tests.pk", other)).status).toBe(403);
    const rows = await testDb().outboxEmail.findMany({ where: { orderId: id, kind: "receipt" } });
    expect(rows.length).toBeLessThanOrEqual(2); // two only if the minute turned between them
    const { renderOrderEmail } = await import("../../src/modules/messages/order.emails");
    const mail = await renderOrderEmail(rows[0]);
    expect(mail?.subject).toMatch(/^Receipt #\d+ from Shop register$/);
    expect(mail?.text).toContain("× Tea");
    expect(mail?.text).not.toContain("Track");
  });
});
