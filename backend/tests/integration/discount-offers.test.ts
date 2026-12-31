/** Discounts beyond a plain code (launch plan, phase 6): automatic, free delivery, buy and get, first day, once per customer. */
import { randomUUID } from "crypto";
import { api, makeProduct, makeShop, useTestApp, type TestShop } from "../helpers/shop";

useTestApp();

let shop: TestShop;
let shirt: string;
let cap: string;
const create = (body: object) => api("POST", `/stores/${shop.storeId}/discount-codes`, { token: shop.token, body });
const off = async (id: string) => api("PATCH", `/stores/${shop.storeId}/discount-codes/${id}`, { token: shop.token, body: { active: false } });

async function cart(items: [string, number][], guest = `guest-${randomUUID()}`) {
  for (const [productId, quantity] of items) {
    const r = await api("POST", `/stores/${shop.storeId}/cart/items`, { guest, body: { productId, quantity } });
    expect(r.status).toBeLessThan(300);
  }
  return guest;
}
const quote = (guest: string, body: object = {}) => api("POST", `/stores/${shop.storeId}/checkout/quote`, { guest, body });
const address = { line1: "House 1, Street 2", city: "Lahore", country: "PK" };
const place = (guest: string, body: object) =>
  api("POST", `/stores/${shop.storeId}/payments/orders`, { guest, body: { method: "cod", name: "Ayesha Khan", address, ...body } });

beforeAll(async () => {
  shop = await makeShop("offers", { taxRate: "0", codEnabled: true, delivery: 200 });
  shirt = await makeProduct(shop, { title: "Shirt", price: 1000, stock: 500 });
  cap = await makeProduct(shop, { title: "Cap", price: 300, stock: 500 });
}, 60_000);

describe("automatic discounts", () => {
  it("applies the one that takes off most, by name, and only while it is on", async () => {
    const small = await create({ automatic: true, code: "Hello sale", type: "percentage", value: 5 });
    const big = await create({ automatic: true, code: "Eid sale", type: "percentage", value: 20, minSubtotal: 1500 });
    expect([small.status, big.status]).toEqual([201, 201]);
    expect(big.json.code).toBe("Eid sale");
    const guest = await cart([[shirt, 1]]);
    let q = await quote(guest);
    expect(q.json.discount).toMatchObject({ code: "Hello sale", automatic: true });
    expect(q.json.discountAmount).toBe(50);
    await cart([[shirt, 1]], guest);
    q = await quote(guest, { city: "Lahore" });
    expect(q.json.discount.code).toBe("Eid sale");
    expect([q.json.discountAmount, q.json.shippingAmount, q.json.total]).toEqual([400, 200, 1800]);

    // Its name is not a code; a code worth less is refused, one worth more replaces it.
    expect((await quote(guest, { discountCode: "eid sale" })).status).toBe(400);
    await create({ code: "TINY", type: "fixed", value: 10 });
    const tiny = await quote(guest, { discountCode: "TINY" });
    expect([tiny.status, tiny.json.detail]).toEqual([400, "Eid sale already takes off more than this code."]);
    await create({ code: "HALF", type: "percentage", value: 50 });
    expect((await quote(guest, { discountCode: "half" })).json).toMatchObject({ discountAmount: 1000, discount: { code: "HALF", automatic: false } });

    const order = await place(guest, { phone: "03001230001", expectedTotal: 1800 });
    expect([order.status, order.json.total]).toEqual([201, 1800]);
    const list = await api("GET", `/stores/${shop.storeId}/discount-codes`, { token: shop.token });
    expect(list.json.find((d: { code: string }) => d.code === "Eid sale").usageCount).toBe(1);

    await off(small.json.id);
    await off(big.json.id);
    expect((await quote(await cart([[shirt, 2]]))).json.discount).toBeNull();
  });

  it("applies at the register too, and a manual discount replaces it", async () => {
    const sale = await create({ automatic: true, code: "Shop sale", type: "percentage", value: 10 });
    const post = (body: object) => api("POST", `/stores/${shop.storeId}/pos/quote`, { token: shop.token, body });
    const items = [{ productId: shirt, quantity: 1 }];
    expect((await post({ items })).json).toMatchObject({ discountAmount: 100, discountCode: "Shop sale", total: 900 });
    expect((await post({ items, discount: { type: "fixed", value: 30 } })).json).toMatchObject({ discountAmount: 30, discountCode: null });
    await off(sale.json.id);
  });

  it("cannot have a usage limit, be once per customer, or make everything free", async () => {
    expect((await create({ automatic: true, code: "Limited", type: "percentage", value: 10, usageLimit: 5 })).status).toBe(400);
    expect((await create({ automatic: true, code: "Once each", type: "percentage", value: 10, oncePerCustomer: true })).status).toBe(400);
    const gift = await create({ automatic: true, code: "Big gift", type: "fixed", value: 5000 });
    expect((await quote(await cart([[cap, 1]]))).json.discountAmount).toBe(0);
    expect((await api("PATCH", `/stores/${shop.storeId}/discount-codes/${gift.json.id}`, { token: shop.token, body: { usageLimit: 3 } })).status).toBe(400);
    await off(gift.json.id);
  });
});

describe("free delivery", () => {
  it("takes the delivery cost away and nothing else, by code or by itself", async () => {
    await create({ code: "FREESHIP", type: "free_shipping", minSubtotal: 500 });
    const guest = await cart([[shirt, 1]]);
    expect((await quote(guest, { city: "Lahore" })).json.total).toBe(1200);
    const q = await quote(guest, { city: "Lahore", discountCode: "FREESHIP" });
    expect(q.json).toMatchObject({ discountAmount: 0, shippingAmount: 0, total: 1000 });
    expect(q.json.delivery.options[0].amount).toBe(0);
    expect((await quote(await cart([[cap, 1]]), { city: "Lahore", discountCode: "FREESHIP" })).status).toBe(400);

    const auto = await create({ automatic: true, code: "Free delivery week", type: "free_shipping" });
    // Shown before the city is known, when there is nothing to take off yet.
    expect((await quote(guest)).json.discount.code).toBe("Free delivery week");
    const placed = await place(guest, { phone: "03001230002", expectedTotal: 1000 });
    expect([placed.status, placed.json.total]).toEqual([201, 1000]);
    // Nothing is delivered from the counter.
    expect((await api("POST", `/stores/${shop.storeId}/pos/quote`, { token: shop.token, body: { items: [{ productId: shirt, quantity: 1 }] } })).json.discountCode).toBeNull();
    expect((await api("POST", `/stores/${shop.storeId}/pos/quote`, { token: shop.token, body: { items: [{ productId: shirt, quantity: 1 }], discountCode: "FREESHIP" } })).status).toBe(400);
    await off(auto.json.id);
  });
});

describe("buy some, get some free", () => {
  it("gives the cheapest units away, once for every full set", async () => {
    await create({ code: "B2G1", type: "buy_x_get_y", buyQuantity: 2, getQuantity: 1 });
    const guest = await cart([[shirt, 1], [cap, 1]]);
    const few = await quote(guest, { discountCode: "B2G1" });
    expect([few.status, few.json.detail]).toEqual([400, "This discount code needs 3 items in the cart: buy 2, get 1 free."]);
    await cart([[shirt, 1]], guest);
    expect((await quote(guest, { discountCode: "B2G1" })).json.discountAmount).toBe(300);
    await cart([[shirt, 3]], guest); // five shirts and a cap: two sets
    expect((await quote(guest, { discountCode: "B2G1" })).json.discountAmount).toBe(1300);
  });

  it("counts only the chosen products", async () => {
    await create({ code: "CAPS", type: "buy_x_get_y", buyQuantity: 1, getQuantity: 1, productIds: [cap] });
    const guest = await cart([[shirt, 4], [cap, 1]]);
    expect((await quote(guest, { discountCode: "CAPS" })).status).toBe(400);
    await cart([[cap, 2]], guest);
    expect((await quote(guest, { discountCode: "CAPS" })).json.discountAmount).toBe(300);
  });

  it("needs its numbers, and only that kind has them", async () => {
    expect((await create({ code: "NONUM", type: "buy_x_get_y", buyQuantity: 2 })).status).toBe(400);
    expect((await create({ code: "NONUM", type: "percentage", value: 10, buyQuantity: 2, getQuantity: 1 })).status).toBe(400);
    expect((await create({ code: "NOVAL", type: "percentage" })).status).toBe(400);
    expect((await create({ code: "NOVAL", type: "free_shipping", value: 5 })).status).toBe(400);
  });
});

describe("first day and once per customer", () => {
  it("waits for its first day", async () => {
    const soon = await create({ code: "SOONER", type: "percentage", value: 10, startsAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(soon.json.status).toBe("scheduled");
    const guest = await cart([[shirt, 1]]);
    expect((await quote(guest, { discountCode: "SOONER" })).json.detail).toBe("This discount code cannot be used yet.");
    const wrong = await api("PATCH", `/stores/${shop.storeId}/discount-codes/${soon.json.id}`, { token: shop.token, body: { expiresAt: new Date().toISOString() } });
    expect(wrong.status).toBe(400);
    const now = await api("PATCH", `/stores/${shop.storeId}/discount-codes/${soon.json.id}`, { token: shop.token, body: { startsAt: null } });
    expect(now.json.status).toBe("active");
    expect((await quote(guest, { discountCode: "SOONER" })).json.discountAmount).toBe(100);
  });

  it("lets each person use a code on one order, by phone or email, even two at once", async () => {
    await create({ code: "FIRST", type: "fixed", value: 100, oncePerCustomer: true });
    const order = async (who: object) => place(await cart([[shirt, 1]]), { discountCode: "FIRST", ...who });
    expect((await order({ phone: "0300 555 0001", email: "first@example.com" })).status).toBe(201);
    const byPhone = await order({ phone: "+92 300 5550001" });
    expect([byPhone.status, byPhone.json.detail]).toEqual([400, "You have already used this discount code. It can be used once per customer."]);
    expect((await order({ phone: "03005550002", email: "FIRST@example.com" })).status).toBe(400);
    const both = await Promise.all([order({ phone: "03005550003" }), order({ phone: "03005550003" })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
  });

  it("gives the code back when the order is cancelled", async () => {
    await create({ code: "BACK", type: "fixed", value: 100, oncePerCustomer: true });
    const who = { phone: "03005550009", discountCode: "BACK" };
    const first = await place(await cart([[shirt, 1]]), who);
    expect((await api("PATCH", `/stores/${shop.storeId}/orders/${first.json.orderId}/status`, { token: shop.token, body: { status: "cancelled" } })).status).toBeLessThan(300);
    expect((await place(await cart([[shirt, 1]]), who)).status).toBe(201);
  });
});
