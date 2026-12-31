import { env } from "../../config/env";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { tenantContext } from "../../lib/tenantContext";
import { formatPrice } from "../../lib/currencies";
import { logger } from "../../lib/logger";
import { Collection } from "../../models/Collection.model";
import { FOR_SALE, Product, sellablesOf } from "../../models/Product.model";
import { Errors } from "../../errors/AppError";
import { collectionService } from "../collections/collection.service";
import { inventoryService } from "../inventory/inventory.service";
import { directoryService } from "../stores/directory.service";

/**
 * Search engines and link previews (production readiness, 2026-11).
 *
 * - robots.txt: keeps private pages (dashboard, register, cart, checkout, accounts) out of search,
 *   and on anything but production keeps the whole site out, so a staging copy is never indexed.
 * - sitemap.xml: the platform's public pages, and every shop listed in the public directory (the
 *   owner's own choice, and enough products to be worth finding) with its collections, pages and products.
 * - product feed: a shop's whole catalogue in the format Google Merchant Center and Meta read, so its
 *   products can show in Google Shopping and on Facebook and Instagram.
 * - preview: the page WhatsApp, Facebook and similar apps read when someone shares a shop or product
 *   link. They do not run JavaScript, so without this every shared link would show ZYRO's generic
 *   card instead of the shop's name, the product, its price and its photo. The web server sends only
 *   those apps here (frontend/nginx/default.conf.template); people get the normal app.
 */

const base = () => env.storefrontUrl.replace(/\/+$/, "");
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const clamp = (text: string, max = 200) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};
/** As the storefront shows a price (frontend/src/lib/format.ts): Rs 450, but Rs 99.50. */
const shownPrice = (amount: number, currency: string) => (Number.isInteger(amount) ? formatPrice(amount, currency).replace(/\.00$/, "") : formatPrice(amount, currency));
const absolute = (url: string | null | undefined) => (!url ? null : /^https?:\/\//.test(url) ? url : `${base()}${url.startsWith("/") ? "" : "/"}${url}`);

/** A page's words without the marks for headings and lists. */
const plainText = (body: string) => body.replace(/^(#+|-)\s+/gm, "");

export function robotsTxt(): string {
  if (env.appEnv !== "production") {
    return ["# Not the live site: nothing here should be in search results.", "User-agent: *", "Disallow: /", ""].join("\n");
  }
  return [
    "User-agent: *",
    "Disallow: /admin",
    "Disallow: /pos",
    "Disallow: /api/",
    "Disallow: /unsubscribe",
    "Disallow: /reset-password",
    "Disallow: /verify-email",
    "Disallow: /store/*/cart",
    "Disallow: /store/*/checkout",
    "Disallow: /store/*/account",
    "Allow: /",
    "",
    `Sitemap: ${base()}/sitemap.xml`,
    "",
  ].join("\n");
}

/** One sitemap file holds at most 50,000 addresses; past that a sitemap index is needed. */
const MAX_URLS = 45_000;
let cached: { xml: string; at: number } | null = null;
const CACHE_MS = 60 * 60 * 1000;

export async function sitemapXml(): Promise<string> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.xml;

  const urls: { loc: string; lastmod?: Date }[] = ["/", "/shop", "/register", "/terms", "/privacy", "/contact"].map((p) => ({ loc: `${base()}${p === "/" ? "/" : p}` }));

  const shops: { id: string }[] = [];
  for (let offset = 0; ; offset += 60) {
    const page = await directoryService.list({ limit: 60, offset, withPhotos: false });
    shops.push(...page.stores);
    if (offset + 60 >= page.total) break;
  }
  const tenants = await prismaUnscoped.tenant.findMany({ where: { id: { in: shops.map((s) => s.id) } }, select: { id: true, slug: true, updatedAt: true } });
  const slugOf = new Map(tenants.map((t) => [t.id, t.slug]));
  const policies = await prismaUnscoped.storePolicy.groupBy({ by: ["tenantId"], where: { tenantId: { in: shops.map((s) => s.id) } }, _max: { updatedAt: true } });
  const policyDate = new Map(policies.map((p) => [p.tenantId, p._max.updatedAt]));
  for (const t of tenants) {
    urls.push({ loc: `${base()}/store/${t.slug}`, lastmod: t.updatedAt }, { loc: `${base()}/store/${t.slug}/products` });
    const policiesUpdated = policyDate.get(t.id);
    if (policiesUpdated) urls.push({ loc: `${base()}/store/${t.slug}/policies`, lastmod: policiesUpdated });
  }

  if (shops.length > 0) {
    const ids = shops.map((s) => s.id);
    const [pages, collections] = await Promise.all([
      prismaUnscoped.storePage.findMany({ where: { tenantId: { in: ids }, visible: true }, select: { tenantId: true, slug: true, updatedAt: true } }),
      Collection.find({ storeId: { $in: ids }, visible: true }).select("storeId updatedAt").lean<{ _id: unknown; storeId: string; updatedAt?: Date }[]>(),
    ]);
    for (const c of collections) urls.push({ loc: `${base()}/store/${slugOf.get(c.storeId)}/collections/${String(c._id)}`, lastmod: c.updatedAt });
    for (const p of pages) urls.push({ loc: `${base()}/store/${slugOf.get(p.tenantId)}/pages/${p.slug}`, lastmod: p.updatedAt });
    const products = await Product.aggregate<{ _id: unknown; storeId: string; updatedAt?: Date }>([
      { $match: { storeId: { $in: shops.map((s) => s.id) }, ...FOR_SALE } },
      { $sort: { updatedAt: -1 } },
      { $limit: MAX_URLS },
      { $project: { _id: 1, storeId: 1, updatedAt: 1 } },
    ]);
    for (const p of products) urls.push({ loc: `${base()}/store/${slugOf.get(p.storeId) ?? p.storeId}/products/${String(p._id)}`, lastmod: p.updatedAt });
  }
  if (urls.length > MAX_URLS) {
    logger.warn({ urls: urls.length, max: MAX_URLS }, "the sitemap is full; some products are left out until a sitemap index is added");
    urls.length = MAX_URLS;
  }

  const body = urls
    .map((u) => `  <url><loc>${escape(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`)
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  cached = { xml, at: Date.now() };
  return xml;
}

/** Tests only: forget the cached sitemap. */
export function clearSitemapCache() {
  cached = null;
}

/** By the shop's short name, or by its id as links were written before 2027. */
const SHOP_PATH = /^\/store\/([a-z0-9-]{3,50})(?:\/(products|collections|pages)\/([a-z0-9-]{1,80}))?\/?$/;
const PLATFORM = {
  title: "ZYRO: a free online shop with AI built in",
  description: "Open a free online shop and let AI write your product titles and descriptions from what shoppers are really searching for.",
  image: "/og-image.png",
};

/** The link-preview page for a shared address: the shop or product's own title, text and photo. */
export async function previewHtml(path: unknown): Promise<string> {
  const p = typeof path === "string" ? path : "/";
  let card = { ...PLATFORM, url: `${base()}/`, type: "website" };
  const match = SHOP_PATH.exec(p);
  if (match) {
    const [, shop, kind, id] = match;
    const select = { id: true, slug: true, name: true, description: true, logoUrl: true, currency: true, isOpen: true };
    const store = (await prismaUnscoped.tenant.findUnique({ where: { id: shop }, select })) ?? (await prismaUnscoped.tenant.findUnique({ where: { slug: shop }, select }));
    if (store) {
      card = { title: store.name, description: clamp(store.description || `Shop ${store.name} online on ZYRO.`), image: store.logoUrl ?? PLATFORM.image, url: `${base()}/store/${store.slug}`, type: "website" };
      // A closed shop shows its name, and nothing of what it sells.
      if (kind === "products" && /^[a-f0-9]{24}$/.test(id) && store.isOpen) {
        const product = await Product.findOne({ storeId: store.id, _id: id, ...FOR_SALE }).select({ title: 1, description: 1, images: 1, salePrice: 1 }).lean();
        if (product) {
          const price = product.salePrice ? shownPrice(Number(product.salePrice.toString()), store.currency) : null;
          card = {
            title: `${product.title} | ${store.name}`,
            description: clamp(`${price ? `${price}. ` : ""}${product.description ?? ""}`) || `${product.title} at ${store.name}.`,
            image: product.images?.[0] ?? card.image,
            url: `${base()}/store/${store.slug}/products/${id}`,
            type: "product",
          };
        }
      }
      if (kind === "collections" && store.isOpen) {
        const c = (await collectionService.listPublic(store.id)).find((x) => x.id === id);
        if (c) card = { title: `${c.title} | ${store.name}`, description: clamp(c.description || `${c.title} at ${store.name}.`), image: c.image ?? card.image, url: `${base()}/store/${store.slug}/collections/${id}`, type: "website" };
      }
      if (kind === "pages" && store.isOpen) {
        const page = await prismaUnscoped.storePage.findFirst({ where: { tenantId: store.id, slug: id, visible: true } });
        if (page) card = { ...card, title: `${page.title} | ${store.name}`, description: clamp(plainText(page.body)), url: `${base()}/store/${store.slug}/pages/${page.slug}` };
      }
    }
  }
  const image = absolute(card.image);
  const meta = [
    ["property", "og:title", card.title],
    ["property", "og:description", card.description],
    ["property", "og:type", card.type],
    ["property", "og:url", card.url],
    ["property", "og:site_name", "ZYRO"],
    ...(image ? [["property", "og:image", image]] : []),
    ["name", "twitter:card", image ? "summary_large_image" : "summary"],
    ["name", "description", card.description],
  ]
    .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}">`)
    .join("\n    ");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>${escape(card.title)}</title>
    <link rel="canonical" href="${escape(card.url)}">
    ${meta}
  </head>
  <body><p><a href="${escape(card.url)}">${escape(card.title)}</a></p></body>
</html>
`;
}

/** Enough for any shop on the plans today; the newest are kept. */
const MAX_FEED = 5000;

/**
 * Every product for sale, each option on its own, as an RSS feed with Google's product fields. Google Merchant
 * Center and Meta's catalogue both read it from its address, every day.
 */
/** Whether a SKU is the number under a real barcode: 8, 12, 13 or 14 digits whose last one checks the rest. */
export function isBarcode(sku: string | null): boolean {
  if (!sku || !/^(\d{8}|\d{12,14})$/.test(sku)) return false;
  const digits = [...sku].map(Number).reverse();
  return digits.reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

export async function productFeed(slug: string): Promise<string> {
  const store = await prismaUnscoped.tenant.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, currency: true, isOpen: true, description: true } });
  if (!store?.isOpen) throw Errors.notFound("Shop");
  const products = await Product.find({ storeId: store.id, ...FOR_SALE }).sort({ createdAt: -1 }).limit(MAX_FEED);
  const lines = products.flatMap((p) => sellablesOf(p).map((s) => ({ p, s })));
  const stock = await tenantContext.run(store.id, async () => await inventoryService.getVariantTotals(prisma, store.id, lines.map((l) => l.s.variantId)));
  const home = `${base()}/store/${store.slug}`;
  const money = (n: number) => `${n.toFixed(2)} ${store.currency}`;
  const items = lines.map(({ p, s }) => {
    const image = absolute(s.image);
    const fields: [string, string | null | false][] = [
      ["g:id", s.variantId],
      ["g:title", clamp(s.title, 150)],
      ["g:description", clamp(p.description || p.title, 5000)],
      ["g:link", `${home}/products/${s.productId}${s.variantTitle ? `?variant=${s.variantId}` : ""}`],
      ["g:image_link", image],
      ...p.images.filter((i) => i !== s.image).slice(0, 9).map((i): [string, string | null] => ["g:additional_image_link", absolute(i)]),
      ["g:availability", (stock.get(s.variantId) ?? 0) > 0 ? "in_stock" : "out_of_stock"],
      ["g:price", money(s.unitMrp)],
      ["g:sale_price", s.unitPrice < s.unitMrp && money(s.unitPrice)],
      ["g:condition", "new"],
      ["g:brand", store.name],
      ["g:gtin", isBarcode(s.sku) && s.sku],
      ["g:mpn", s.sku],
      // Most small shops' goods have no barcode of their own; without this line Google asks for one.
      ["g:identifier_exists", !s.sku && "no"],
      ["g:item_group_id", s.variantTitle && s.productId],
      ["g:product_type", p.category],
    ];
    return `    <item>${fields.flatMap(([k, v]) => (v ? [`<${k}>${escape(v)}</${k}>`] : [])).join("")}</item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escape(store.name)}</title>
    <link>${escape(home)}</link>
    <description>${escape(store.description || `Products from ${store.name}`)}</description>
${items.join("\n")}
  </channel>
</rss>
`;
}
