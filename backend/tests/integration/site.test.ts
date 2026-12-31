/** A shop's own pages and menu, and what search engines and Google Shopping read (launch plan, phase 6). */
import { api, makeProduct, makeShop, testDb, useTestApp, type TestShop } from "../helpers/shop";

useTestApp();

let shop: TestShop;
let other: TestShop;
let mug: string;
const own = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, as = shop) => api(method, `/stores/${shop.storeId}${path}`, { token: as.token, body });
const write = async (title: string, body = "Hello.", more = {}) => (await own("POST", "/site/pages", { title, body, ...more })).json;
const profile = async () => (await api("GET", `/stores/${shop.slug}`)).json;

beforeAll(async () => {
  shop = await makeShop("site");
  other = await makeShop("site-other");
  mug = await makeProduct(shop, { title: "Mug <blue>", price: 500, stock: 3, category: "Mugs" });
}, 60_000);

describe("pages", () => {
  it("get an address from their title that never changes", async () => {
    const page = await write("Size guide & fit", "# Small\r\n\r\n- 36 cm");
    expect(page).toMatchObject({ slug: "size-guide-fit", body: "# Small\n\n- 36 cm", visible: true });
    expect((await write("Size guide, fit!")).slug).toBe("size-guide-fit-2");
    expect((await write("ہمارے بارے میں")).slug).toBe("page");
    const saved = await own("PUT", `/site/pages/${page.id}`, { title: "Which size?", body: "New words." });
    expect(saved.json).toMatchObject({ slug: "size-guide-fit", title: "Which size?" });
    const read = await api("GET", `/stores/${shop.storeId}/pages/size-guide-fit`);
    expect(read).toMatchObject({ status: 200, json: { title: "Which size?", body: "New words." } });
  });

  it("are not shown while hidden, and are gone once deleted", async () => {
    const page = await write("Secret plans", "Soon.", { visible: false });
    expect((await api("GET", `/stores/${shop.storeId}/pages/secret-plans`)).status).toBe(404);
    expect((await profile()).pages.map((p: { slug: string }) => p.slug)).not.toContain("secret-plans");
    expect((await own("DELETE", `/site/pages/${page.id}`)).status).toBe(204);
    expect((await own("GET", `/site/pages/${page.id}`)).status).toBe(404);
  });

  it("need a title and words, and belong to the shop's owner", async () => {
    expect((await own("POST", "/site/pages", { title: "", body: "x" })).status).toBe(400);
    expect((await own("POST", "/site/pages", { title: "x", body: "  " })).status).toBe(400);
    expect((await own("GET", "/site/pages", undefined, other)).status).toBe(403);
    const mine = await write("Mine");
    expect((await api("PUT", `/stores/${other.storeId}/site/pages/${mine.id}`, { token: other.token, body: { title: "Taken", body: "x" } })).status).toBe(404);
  });
});

describe("the menu", () => {
  it("shows what the owner chose, by its name today, and the categories again when emptied", async () => {
    expect((await profile()).menu).toBeNull();
    const category = (await own("GET", "/categories")).json.data?.[0] ?? (await own("GET", "/categories")).json[0];
    const c = (await own("POST", "/catalog/collections", { title: "Gifts", kind: "chosen", productIds: [mug] })).json;
    const page = await write("About us");
    const set = await own("PUT", "/site/menu", { items: [{ type: "page", id: page.id }, { type: "collection", id: c.id }, { type: "category", id: category.id }, { type: "page", id: page.id }, { type: "page", id: "gone" }] });
    expect(set.json.items.map((i: { title: string }) => i.title)).toEqual(["About us", "Gifts", "Mugs"]);
    await own("PUT", `/site/pages/${page.id}`, { title: "Our story", body: "x" });
    expect((await profile()).menu).toEqual([
      { title: "Our story", path: "/pages/about-us" },
      { title: "Gifts", path: `/collections/${c.id}` },
      { title: "Mugs", path: "/products?category=Mugs" },
    ]);
    // Hidden or deleted things leave it by themselves.
    await own("DELETE", `/site/pages/${page.id}`);
    expect((await profile()).menu).toHaveLength(2);
    await own("PUT", "/site/menu", { items: [] });
    expect((await profile()).menu).toBeNull();
    expect((await own("PUT", "/site/menu", { items: Array(13).fill({ type: "page", id: "x" }) })).status).toBe(400);
  });
});

describe("search engines", () => {
  it("find collections and pages in the sitemap, and get their own link cards", async () => {
    for (const title of ["Cup", "Bowl"]) await makeProduct(shop, { title, price: 100, stock: 1 });
    const c = (await own("POST", "/catalog/collections", { title: "For winter", description: "Warm things.", kind: "chosen", productIds: [mug] })).json;
    await write("Delivery times", "# When\n\nTwo days.");
    (await import("../../src/modules/seo/seo.service")).clearSitemapCache();
    const xml = (await api("GET", "/seo/sitemap.xml")).text;
    expect(xml).toContain(`/store/${shop.slug}/collections/${c.id}</loc>`);
    expect(xml).toContain(`/store/${shop.slug}/pages/delivery-times</loc>`);
    const card = async (path: string) => (await api("GET", `/seo/preview?path=/store/${shop.slug}${path}`)).text;
    expect(await card(`/collections/${c.id}`)).toContain('<title>For winter | Shop site</title>');
    expect(await card("/pages/delivery-times")).toContain('content="When Two days."');
    expect(await card("/pages/nothing")).toContain("<title>Shop site</title>");
  });

  it("the product feed has each option with its price and stock, and nothing from a closed shop", async () => {
    const shirt = (await own("POST", "/products", { title: "Shirt", price: 1000, category: "Things", discountType: "percent", discountValue: 10, options: [{ name: "Size", values: ["S", "L"] }], variants: [{ values: ["S"], actualPrice: 1000, sku: "SH-S", stock: 0 }, { values: ["L"], actualPrice: 1200, stock: 2 }] })).json;
    const feed = await api("GET", `/seo/shops/${shop.slug}/products.xml`);
    expect(feed.status).toBe(200);
    const item = (has: string) => feed.text.split("<item>").find((i) => i.includes(has))!;
    expect(item("Mug")).toContain("<g:title>Mug &lt;blue&gt;</g:title>");
    expect(item("Mug")).toContain("<g:price>500.00 PKR</g:price>");
    expect(item("Mug")).toContain("<g:availability>in_stock</g:availability>");
    expect(item("Mug")).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(shirt.variants).toHaveLength(2);
    expect(item("Shirt (S)")).toContain("<g:availability>out_of_stock</g:availability>");
    expect(item("Shirt (S)")).toContain("<g:mpn>SH-S</g:mpn>");
    expect(item("Shirt (L)")).toContain("<g:sale_price>1080.00 PKR</g:sale_price>");
    expect(item("Shirt (L)")).toContain(`<g:item_group_id>${shirt.id}</g:item_group_id>`);
    expect(item("Shirt (L)")).toContain(`/products/${shirt.id}?variant=`);
    await testDb().tenant.update({ where: { id: shop.storeId }, data: { isOpen: false } });
    expect((await api("GET", `/seo/shops/${shop.slug}/products.xml`)).status).toBe(404);
  });
});
