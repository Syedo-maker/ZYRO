/**
 * Launch phase 3, against real Postgres, MongoDB and Redis: products with sizes and colours sold online and
 * at the register, their stock by variant, drafts and archived products kept from shoppers, stock counts,
 * moves between locations, collections, bulk changes, and the CSV import and export.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let Product: typeof import("../../src/models/Product.model").Product;

const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-${tag}-${suffix}@mail.zyro-tests.pk`;
const storeIds: string[] = [];
type Verb = "get" | "post" | "put" | "patch" | "delete";
const call = async (method: Verb, path: string, opts: { token?: string; body?: unknown; csv?: string; guest?: string } = {}) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (opts.token) r = r.set("Authorization", `Bearer ${opts.token}`);
  if (opts.guest) r = r.set("X-Guest-Session-Id", opts.guest);
  const res = await (opts.csv !== undefined ? r.set("Content-Type", "text/csv").send(opts.csv) : opts.body === undefined ? r : r.send(opts.body as object));
  return { status: res.status, body: res.body, text: res.text };
};
async function merchant(tag: string) {
  const reg = await call("post", "/auth/register", { body: { email: mail(tag), password: "password123", storeName: `Shop ${tag}`, storeSlug: `e2e-${tag}-${suffix}`, currency: "PKR" } });
  const token = reg.body.accessToken as string;
  const id = (await call("get", "/users/me/stores", { token })).body[0].id as string;
  storeIds.push(id);
  const s = (method: Verb, path: string, body?: unknown) => call(method, `/stores/${id}${path}`, { token, body });
  const csv = (path: string, text: string) => call("post", `/stores/${id}${path}`, { token, csv: text });
  return { token, id, s, csv };
}
let A: Awaited<ReturnType<typeof merchant>>;
let B: Awaited<ReturnType<typeof merchant>>;
const guest = `guest-session-${suffix}-0001`;
const shop = (method: Verb, path: string, body?: unknown) => call(method, `/stores/${A.id}${path}`, { guest, body });

const shirtInput = {
  title: "Cotton shirt",
  category: "Clothes",
  options: [{ name: "Colour", values: ["Red", "Blue"] }, { name: "Size", values: ["S", "L"] }],
  variants: [
    { values: ["Red", "S"], actualPrice: 1000, sku: "SH-RS", costPrice: 400, stock: 5 },
    { values: ["Red", "L"], actualPrice: 1200, sku: "SH-RL", stock: 3 },
    { values: ["Blue", "S"], actualPrice: 1000, sku: "SH-BS", stock: 0 },
  ],
  discountType: "percent",
  discountValue: 10,
};
let shirt: any;
const v = (title: string, of = shirt) => of.variants.find((x: any) => x.title === title);
const units = async (variantId: string) => (await db.inventoryLevel.findMany({ where: { tenantId: A.id, variantId } })).reduce((n, l) => n + l.quantity, 0);
/** The history always adds up to the count. */
const ledgerAgrees = async (variantId: string) => {
  const rows = await db.stockMovement.findMany({ where: { tenantId: A.id, variantId } });
  expect(rows.reduce((n, r) => n + r.quantityChange, 0)).toBe(await units(variantId));
};

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ Product } = await import("../../src/models/Product.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  await Product.syncIndexes();
  A = await merchant("cat-a");
  B = await merchant("cat-b");
  const made = await A.s("post", "/products", shirtInput);
  expect(made.status).toBe(201);
  shirt = made.body;
});

afterAll(async () => {
  await Product.deleteMany({ storeId: { $in: storeIds } });
  await (await import("../../src/models/Collection.model")).Collection.deleteMany({ storeId: { $in: storeIds } });
  await db.tenant.deleteMany({ where: { id: { in: storeIds } } });
  await db.user.deleteMany({ where: { email: { endsWith: `${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("a product with options", () => {
  it("shows each variant with its own price and stock, and the cheapest as its own price", async () => {
    const p = (await shop("get", `/products/${shirt.id}`)).body;
    expect(p).toMatchObject({ salePrice: 900, actualPrice: 1000, priceVaries: true, stock: 8, sku: null });
    expect(p.variants.map((x: any) => [x.title, x.salePrice, x.stock])).toEqual([["Red, S", 900, 5], ["Red, L", 1080, 3], ["Blue, S", 900, 0]]);
    // What it costs the shop is nobody else's business.
    expect(JSON.stringify(p)).not.toContain("costPrice");
    const own = (await A.s("get", `/catalog/products/${shirt.id}`)).body;
    expect(v("Red, S", own).costPrice).toBe(400);
  });

  it("needs an option to be chosen, and holds the cart to that variant's stock", async () => {
    expect((await shop("post", "/cart/items", { productId: shirt.id, quantity: 1 })).status).toBe(404);
    expect((await shop("post", "/cart/items", { productId: shirt.id, variantId: v("Blue, S").id, quantity: 1 })).status).toBe(409);
    expect((await shop("post", "/cart/items", { productId: shirt.id, variantId: v("Red, L").id, quantity: 4 })).status).toBe(409);
    await shop("post", "/cart/items", { productId: shirt.id, variantId: v("Red, L").id, quantity: 1 });
    const cart = (await shop("post", "/cart/items", { productId: shirt.id, variantId: v("Red, S").id, quantity: 2 })).body;
    expect(cart.items.map((i: any) => [i.title, i.variantTitle, i.unitPrice, i.quantity]).sort()).toEqual([["Cotton shirt (Red, L)", "Red, L", 1080, 1], ["Cotton shirt (Red, S)", "Red, S", 900, 2]]);
    expect(cart.subtotal).toBe(2880);
    const line = cart.items.find((i: any) => i.variantTitle === "Red, L");
    expect((await shop("patch", `/cart/items/${encodeURIComponent(line.id)}`, { quantity: 2 })).body.subtotal).toBe(3960);
  });

  it("is sold online, and cancelled, by variant", async () => {
    await A.s("patch", "/payments/settings", { codEnabled: true });
    const placed = await shop("post", "/payments/orders", { method: "cod", name: "Ayesha Khan", email: mail("buyer"), phone: "03001234567", address: { line1: "12 Mall Road", city: "Lahore", state: "Punjab", postalCode: "54000", country: "PK" } });
    expect([placed.status, placed.body.detail]).toEqual([201, undefined]);
    expect([await units(v("Red, S").id), await units(v("Red, L").id)]).toEqual([3, 1]);
    const order = (await A.s("get", `/orders/${placed.body.orderId}`)).body;
    expect(order.items.map((i: any) => i.variantId).sort()).toEqual([v("Red, S").id, v("Red, L").id].sort());
    expect((await A.s("patch", `/orders/${placed.body.orderId}/status`, { status: "cancelled" })).status).toBe(200);
    expect([await units(v("Red, S").id), await units(v("Red, L").id)]).toEqual([5, 3]);
    await ledgerAgrees(v("Red, L").id);
  });

  it("is sold and returned at the register by variant, found by scanning its SKU", async () => {
    await A.s("post", "/pos/shift/open", { openingFloat: 0 });
    const scanned = (await A.s("get", "/pos/products?code=SH-RL")).body[0];
    expect(scanned).toMatchObject({ id: shirt.id, variantId: v("Red, L").id, stock: 8 });
    const items = [{ productId: shirt.id, variantId: scanned.variantId, quantity: 2 }];
    expect((await A.s("post", "/pos/quote", { items: [{ productId: shirt.id, quantity: 1 }] })).status).toBe(400);
    const quote = (await A.s("post", "/pos/quote", { items: [{ ...items[0], quantity: 9 }] })).body;
    expect(quote.shortages).toEqual([expect.objectContaining({ variantId: scanned.variantId, requested: 9, available: 3 })]);
    const held = (await A.s("post", "/pos/held", { items })).body;
    expect(held.items[0].title).toBe("Cotton shirt (Red, L)");
    const sale = (await A.s("post", "/pos/sales", { items, payments: [{ method: "cash", amount: 2160 }] })).body;
    expect(await units(scanned.variantId)).toBe(1);
    await A.s("post", `/pos/sales/${sale.id}/returns`, { items: [{ orderItemId: sale.items[0].id, quantity: 1 }] });
    expect(await units(scanned.variantId)).toBe(2);
    // The best sellers list names the product, not the size.
    const best = (await A.s("get", `/analytics/summary?from=${encodeURIComponent(new Date(Date.now() - 864e5).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 6e4).toISOString())}`)).body.topProducts;
    expect(best[0]).toMatchObject({ title: "Cotton shirt", unitsSold: 1 });
  });

  it("two people cannot both buy the last one of a size", async () => {
    await A.s("patch", `/products/${shirt.id}/stock`, { stock: 1, variantId: v("Red, L").id });
    const sell = () => A.s("post", "/pos/sales", { items: [{ productId: shirt.id, variantId: v("Red, L").id, quantity: 1 }], payments: [{ method: "cash", amount: 1080 }] });
    expect((await Promise.all([sell(), sell()])).map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await units(v("Red, L").id)).toBe(0);
  });

  it("goes in a draft order by variant", async () => {
    const d = (await A.s("post", "/draft-orders", { name: "Bilal", items: [{ productId: shirt.id, variantId: v("Red, S").id, quantity: 1 }, { productId: shirt.id, quantity: 1 }] })).body;
    expect(d.items.map((i: any) => [i.title, i.available])).toEqual([["Cotton shirt (Red, S)", true], [null, false]]);
  });
});

describe("editing options", () => {
  it("keeps the stock of variants that stay, empties those that go, and counts new ones from what is given", async () => {
    const before = await units(v("Red, S").id);
    const own = (await A.s("get", `/catalog/products/${shirt.id}`)).body;
    const res = await A.s("put", `/products/${shirt.id}`, {
      title: own.title,
      categoryId: own.categoryId,
      options: [{ name: "Colour", values: ["Red", "Green"] }, { name: "Size", values: ["S", "L"] }],
      variants: [{ id: v("Red, S").id, values: ["Red", "S"], actualPrice: 1500, sku: "SH-RS" }, { values: ["Red", "L"], actualPrice: 1600 }, { values: ["Green", "L"], actualPrice: 1700, stock: 4 }],
    });
    expect(res.status).toBe(200);
    // Named by id or by the same values: the same variant. No discount was sent, so it is gone.
    expect(res.body.variants.map((x: any) => [x.id === v("Red, S").id || x.id === v("Red, L").id, x.title, x.salePrice, x.stock])).toEqual([[true, "Red, S", 1500, before], [true, "Red, L", 1600, 0], [false, "Green, L", 1700, 4]]);
    expect(await units(v("Blue, S").id)).toBe(0);
    shirt = res.body;
  });

  it("a request that says nothing about options leaves them as they are", async () => {
    const res = await A.s("put", `/products/${shirt.id}`, { title: "Cotton shirt, new", categoryId: shirt.categoryId, actualPrice: 1, stock: 99 });
    expect(res.body.variants.map((x: any) => x.actualPrice)).toEqual([1500, 1600, 1700]);
    expect(res.body.stock).toBe(shirt.stock);
  });

  it("explains what does not fit together", async () => {
    const send = async (change: object) => (await A.s("post", "/products", { ...shirtInput, title: "Other", ...change })).body.detail as string;
    expect(await send({ variants: [{ values: ["Red"], actualPrice: 1 }] })).toContain("does not match");
    expect(await send({ variants: [shirtInput.variants[0], { ...shirtInput.variants[0], sku: "X" }] })).toContain("there twice");
    expect(await send({ variants: [] })).toContain("Keep at least one variant");
    // A SKU another product's variant already has, as a variant's and as a product's own.
    expect(await send({ variants: [{ ...shirtInput.variants[0], sku: "SH-RS" }] })).toContain("already used by Cotton shirt");
    expect((await A.s("post", "/products", { title: "Cap", actualPrice: 1, category: "Clothes", sku: "SH-RS" })).body.detail).toContain("already used by Cotton shirt");
    // Another store may use it.
    expect((await B.s("post", "/products", { title: "Cap", actualPrice: 1, category: "Clothes", sku: "SH-RS" })).status).toBe(201);
  });

  it("goes back to one form, with its own count", async () => {
    const made = (await A.s("post", "/products", { ...shirtInput, title: "Scarf", variants: [{ values: ["Red", "S"], actualPrice: 100, stock: 7 }] })).body;
    const back = (await A.s("put", `/products/${made.id}`, { title: "Scarf", categoryId: made.categoryId, actualPrice: 80, stock: 2, options: [], variants: [] })).body;
    expect(back).toMatchObject({ variants: [], stock: 2, salePrice: 80 });
    expect(await units(made.variants[0].id)).toBe(0);
  });
});

describe("drafts and archived products", () => {
  it("are seen by the team only, and cannot be sold", async () => {
    const p = (await A.s("post", "/products", { title: "Secret lamp", actualPrice: 500, category: "Home", stock: 5, status: "draft" })).body;
    const hidden = async () => {
      expect((await shop("get", `/products/${p.id}`)).status).toBe(404);
      expect((await shop("get", "/products?q=secret")).body.data).toEqual([]);
      expect((await shop("get", "/products/suggest?q=secr")).body).toEqual([]);
      expect((await shop("post", "/cart/items", { productId: p.id, quantity: 1 })).status).toBe(404);
      expect((await A.s("get", "/pos/products?q=secret")).body).toEqual([]);
      expect((await A.s("post", "/pos/quote", { items: [{ productId: p.id, quantity: 1 }] })).status).toBe(404);
    };
    await hidden();
    expect((await A.s("get", "/catalog/products?status=draft")).body.data.map((x: any) => x.title)).toEqual(["Secret lamp"]);
    expect((await call("get", `/stores/${A.id}/catalog/products`, { token: B.token })).status).toBe(403);
    expect((await call("get", `/stores/${A.id}/catalog/products`)).status).toBe(401);

    await A.s("post", "/catalog/bulk", { action: "status", ids: [p.id], status: "active" });
    expect((await shop("post", "/cart/items", { productId: p.id, quantity: 1 })).status).toBe(200);
    // Taken off sale while in a cart: it leaves the cart.
    await A.s("post", "/catalog/bulk", { action: "status", ids: [p.id], status: "archived" });
    expect((await shop("get", "/cart")).body.items.some((i: any) => i.productId === p.id)).toBe(false);
    await hidden();
  });
});

describe("stock", () => {
  let mug: any;
  beforeAll(async () => {
    mug = (await A.s("post", "/products", { title: "Mug", actualPrice: 300, category: "Home", stock: 10, sku: "MUG" })).body;
  });
  const change = (body: object) => A.s("post", "/stock/adjust", { items: [{ productId: mug.id, ...body }], reason: "received", note: "Delivery" });

  it("is counted and changed by hand, with who and why in the history", async () => {
    expect((await change({ by: 5 })).body.data[0].quantity).toBe(15);
    expect((await A.s("post", "/stock/adjust", { items: [{ productId: mug.id, by: -20 }], reason: "damaged" })).status).toBe(409);
    expect((await change({ set: 12 })).body.data[0].quantity).toBe(12);
    const history = (await A.s("get", `/stock/history?productId=${mug.id}`)).body.data;
    expect(history.map((h: any) => [h.type, h.change, h.after])).toEqual([["adjustment", -3, 12], ["restock", 5, 15], ["initial", 10, 10]]);
    expect(history[1]).toMatchObject({ reason: "received", note: "Delivery", location: "Main Store", title: "Mug", by: mail("cat-a") });
    await ledgerAgrees(mug.id);
  });

  it("all of a change is saved or none of it", async () => {
    const before = await units(mug.id);
    const res = await A.s("post", "/stock/adjust", { items: [{ productId: mug.id, by: 1 }, { productId: shirt.id, variantId: v("Red, L").id, by: -50 }], reason: "other" });
    expect(res.status).toBe(409);
    expect(await units(mug.id)).toBe(before);
  });

  it("is low at its own count, and listed as low or out", async () => {
    await A.s("put", "/stock/low-at", { productId: mug.id, lowAt: 20 });
    const low = (await A.s("get", "/stock?state=low&q=mug")).body;
    expect(low.data).toEqual([expect.objectContaining({ title: "Mug", quantity: 12, lowAt: 20, state: "low" })]);
    expect((await A.s("get", "/stock?state=out")).body.data.map((r: any) => r.variantTitle)).toContain("Red, L");
  });

  it("moves between locations, and only the default one sells online", async () => {
    const shed = (await A.s("post", "/locations", { name: "Warehouse" })).body;
    expect((await A.s("post", "/locations", { name: "warehouse" })).status).toBe(409);
    const main = (await A.s("get", "/locations")).body.find((l: any) => l.isDefault);
    const move = (quantity: number) => A.s("post", "/stock/transfer", { fromLocationId: main.id, toLocationId: shed.id, items: [{ productId: mug.id, quantity }] });
    expect((await move(50)).status).toBe(409);
    expect((await move(8)).status).toBe(204);
    expect((await shop("get", `/products/${mug.id}`)).body.stock).toBe(4);
    expect((await A.s("get", `/catalog/products/${mug.id}`)).body).toMatchObject({ stock: 4, stockElsewhere: 8 });
    expect((await shop("post", "/cart/items", { productId: mug.id, quantity: 5 })).status).toBe(409);
    await ledgerAgrees(mug.id);
    // Used now, so it stays; and the default one always does.
    expect((await A.s("delete", `/locations/${shed.id}`)).status).toBe(409);
    expect((await A.s("delete", `/locations/${main.id}`)).status).toBe(409);
    // The open register is selling from the main one.
    expect((await A.s("patch", `/locations/${shed.id}`, { isDefault: true })).status).toBe(409);
    expect((await call("get", `/stores/${A.id}/stock`, { token: B.token })).status).toBe(403);
    expect((await B.s("post", "/stock/transfer", { fromLocationId: main.id, toLocationId: shed.id, items: [{ productId: mug.id, quantity: 1 }] })).status).toBe(404);
  });
});

describe("collections", () => {
  it("hold what was picked, or whatever fits the rules, and only what is for sale", async () => {
    const [cup, tray, old] = await Promise.all(
      [["Cup", 100, "active"], ["Tray", 900, "active"], ["Old tray", 900, "archived"]].map(async ([title, actualPrice, status]) => (await A.s("post", "/products", { title, actualPrice, status, category: "Kitchen", stock: 1, tags: title === "Cup" ? ["Gift"] : [] })).body)
    );
    const picked = (await A.s("post", "/catalog/collections", { title: "Picked", kind: "chosen", productIds: [cup.id, old.id] })).body;
    const rules = (await A.s("post", "/catalog/collections", { title: "Trays over 500", kind: "rules", match: "all", rules: [{ field: "title", value: "tray" }, { field: "price_above", value: "500" }] })).body;
    expect([picked.productCount, rules.productCount]).toEqual([1, 1]);
    const titles = async (id: string) => (await shop("get", `/products?collection=${id}`)).body.data.map((p: any) => p.title);
    expect(await titles(picked.id)).toEqual(["Cup"]);
    expect(await titles(rules.id)).toEqual(["Tray"]);
    const any = (await A.s("put", `/catalog/collections/${rules.id}`, { title: "Kitchen picks", kind: "rules", match: "any", rules: [{ field: "tag", value: "gift" }, { field: "title", value: "tray" }] })).body;
    expect(any.productCount).toBe(2);

    expect((await shop("get", "/collections")).body.map((c: any) => c.title)).toEqual(["Kitchen picks", "Picked"]);
    expect((await A.s("get", `/catalog/collections/${picked.id}`)).body.products.map((p: { id: string }) => p.id)).toEqual([cup.id, old.id]);
    for (const order of [[cup, tray], [tray, cup]]) {
      await A.s("put", `/catalog/collections/${picked.id}`, { title: "Picked", kind: "chosen", productIds: order.map((p) => p.id) });
      expect((await shop("get", `/products?collection=${picked.id}`)).body.data.map((p: { id: string }) => p.id)).toEqual(order.map((p) => p.id));
    }
    await A.s("put", `/catalog/collections/${picked.id}`, { title: "Picked", kind: "chosen", productIds: [cup.id, tray.id], visible: false });
    expect((await shop("get", "/collections")).body.map((c: any) => c.title)).toEqual(["Kitchen picks"]);
    expect((await shop("get", `/products?collection=${picked.id}`)).status).toBe(404);
    expect((await call("get", `/stores/${B.id}/products?collection=${rules.id}`)).status).toBe(404);

    await A.s("delete", `/products/${cup.id}`);
    expect((await A.s("get", `/catalog/collections/${picked.id}`)).body.productIds).toEqual([tray.id]);
    expect((await A.s("post", "/catalog/collections", { title: "Empty", kind: "rules", rules: [] })).status).toBe(400);
  });
});

describe("several products at once", () => {
  it("takes a discount, tags and a category, and names what it could not change", async () => {
    const [cheap, dear] = await Promise.all([50, 500].map(async (actualPrice) => (await A.s("post", "/products", { title: `Bulk ${actualPrice}`, actualPrice, category: "Home" })).body));
    const ids = [cheap.id, dear.id];
    const res = (await A.s("post", "/catalog/bulk", { action: "discount", ids, type: "amount", value: 100 })).body;
    expect(res).toMatchObject({ changed: 1, failed: [{ title: "Bulk 50" }] });
    expect((await shop("get", `/products/${dear.id}`)).body).toMatchObject({ salePrice: 400, actualPrice: 500 });
    await A.s("post", "/catalog/bulk", { action: "add_tags", ids, tags: ["New"] });
    await A.s("post", "/catalog/bulk", { action: "discount", ids, type: "amount", value: 0 });
    expect((await shop("get", `/products/${dear.id}`)).body).toMatchObject({ salePrice: 500, discountType: null, tags: ["New"] });
    expect((await call("post", `/stores/${B.id}/catalog/bulk`, { token: B.token, body: { action: "delete", ids } })).body.changed).toBe(0);
    expect((await A.s("post", "/catalog/bulk", { action: "delete", ids })).body.changed).toBe(2);
  });
});

describe("a spreadsheet of products", () => {
  const run = async (m: typeof A, text: string) => {
    const sum = { created: 0, updated: 0, failed: [] as any[] };
    for (let done = 0, total = 1; done < total; ) {
      const r = (await m.csv(`/catalog/import?offset=${done}`, text)).body;
      sum.created += r.created;
      sum.updated += r.updated;
      sum.failed.push(...r.failed);
      ({ done, total } = r);
    }
    return sum;
  };

  it("previews without saving, then adds a clothing range in sizes and colours", async () => {
    const rows = ["Title,Category,Option 1,Value 1,Option 2,Value 2,SKU,Price,Discount,Stock"];
    for (let p = 1; p <= 30; p++) for (const c of ["Black", "White"]) for (const s of ["S", "M", "L"]) rows.push(`Kurta ${p},Kurtas,Colour,${c},Size,${s},K${p}-${c[0]}${s},"1,500",10%,${p}`);
    rows.push("Broken,Kurtas,,,,,,abc,,1");
    const text = rows.join("\r\n");
    const count = await db.inventoryLevel.count({ where: { tenantId: B.id } });
    const preview = (await B.csv("/catalog/import/preview", text)).body;
    expect(preview).toMatchObject({ total: 31, create: 30, update: 0, errors: 1, overPlan: 0 });
    expect(preview.rows[0]).toMatchObject({ action: "error", line: 182, problem: expect.stringContaining('"abc" is not a price') });
    expect(await db.inventoryLevel.count({ where: { tenantId: B.id } })).toBe(count);

    expect(await run(B, text)).toMatchObject({ created: 30, updated: 0, failed: [{ title: "Broken" }] });
    const one = (await call("get", `/stores/${B.id}/products?q=${encodeURIComponent("Kurta 7")}&exact=true`)).body.data.find((p: any) => p.title === "Kurta 7");
    expect(one).toMatchObject({ stock: 42, salePrice: 1350, category: "Kurtas" });
    expect(one.variants).toHaveLength(6);
    // The same file again changes nothing and adds nothing.
    expect(await run(B, text)).toMatchObject({ created: 0, updated: 30 });
  }, 60_000);

  it("reads back its own export, and a price list by SKU changes only what it names", async () => {
    const file = (await B.s("get", "/catalog/export")).text;
    expect(file.split("\r\n").length).toBe(1 + 1 + 180 + 1);
    const again = (await B.csv("/catalog/import/preview", file)).body;
    expect(again).toMatchObject({ create: 0, update: 31, errors: 0 });

    expect(await run(B, "SKU,Price,Stock\nK7-BS,2000,1\nNOPE,5,5")).toMatchObject({ updated: 1, failed: [{ title: "NOPE" }] });
    const one = (await B.s("get", "/catalog/products?q=Kurta 7")).body.data.find((p: any) => p.title === "Kurta 7");
    expect(one.variants.map((x: any) => [x.actualPrice, x.stock])).toEqual([[2000, 1], [1500, 7], [1500, 7], [1500, 7], [1500, 7], [1500, 7]]);
    expect(one.discountValue).toBe(10);
  }, 60_000);

  it("reads a Shopify product file", async () => {
    const text = [
      "Handle,Title,Body (HTML),Type,Tags,Option1 Name,Option1 Value,Variant SKU,Variant Inventory Qty,Variant Price,Variant Compare At Price,Image Src,Status",
      'linen-dress,Linen Dress,"<p>Light &amp; cool</p><p>Hand wash</p>",Dresses,"summer, linen",Size,S,LD-S,4,2700,3000,https://cdn.example.com/a.jpg,active',
      "linen-dress,,,,,,M,LD-M,0,2700,3000,https://cdn.example.com/b.jpg,",
      "gift-card,Gift Wrap,,,,Title,Default Title,GW,10,50,,,draft",
    ].join("\n");
    expect(await run(A, text)).toMatchObject({ created: 2, failed: [] });
    const dress = (await A.s("get", "/catalog/products?q=linen")).body.data[0];
    expect(dress).toMatchObject({ description: "Light & cool\nHand wash", salePrice: 2700, actualPrice: 3000, tags: ["summer", "linen"], images: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"], stock: 4 });
    expect((await A.s("get", "/catalog/products?q=gift wrap")).body.data[0]).toMatchObject({ status: "draft", options: [], sku: "GW", category: "Other" });
    // A SKU, typed as it is on the label, finds that product alone.
    expect((await A.s("get", "/catalog/products?q=gw")).body.pagination.total).toBe(1);
  });

  it("is refused without a title or SKU column, and for someone without the permission", async () => {
    expect((await A.csv("/catalog/import/preview", "a,b\n1,2")).body.detail).toContain("Title column");
    expect((await call("post", `/stores/${A.id}/catalog/import`, { token: B.token, csv: "Title,Price\nx,1" })).status).toBe(403);
  });
});
