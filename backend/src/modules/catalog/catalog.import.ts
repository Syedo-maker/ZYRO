import { Types, type HydratedDocument } from "mongoose";
import { parseCsv, toCsv } from "../../lib/csv";
import { AppError, Errors } from "../../errors/AppError";
import { prisma } from "../../lib/prisma";
import { Category, normalizeCategoryName } from "../../models/Category.model";
import { discountOf, Product, PRODUCT_STATUSES, sellablesOf, statusOf, type ProductDocument, type ProductStatus } from "../../models/Product.model";
import { planService } from "../billing/plan.service";
import { inventoryService } from "../inventory/inventory.service";
import { productService } from "../products/product.service";
import { productInputSchema, type ProductInput } from "../products/product.validation";
import { problemText } from "../../lib/problems";

/**
 * Products to and from a spreadsheet. One row is one thing that can be sold, so a shirt in three sizes is
 * three rows with the same title. A file exported from Shopify is read too: its headings are among the
 * names below. Nothing is saved until the owner has seen the preview, and then in parts of PART products,
 * each asked for by the browser, so no request runs long and a stopped import can simply be run again.
 */

export const MAX_ROWS = 10_000;
export const PART = 25;
const PREVIEW_ROWS = 200;

/** Our heading for each column, and the others it is known by (lower case, letters and numbers only). */
const COLUMNS = {
  id: ["id", "product id"],
  handle: ["handle", "url handle"],
  title: ["title", "name", "product", "product name"],
  description: ["description", "body html", "body"],
  category: ["category", "type", "product type"],
  status: ["status"],
  tags: ["tags"],
  images: ["images", "image", "image src", "image url", "product image url"],
  option1: ["option 1", "option1 name", "option1"],
  value1: ["value 1", "option1 value"],
  option2: ["option 2", "option2 name", "option2"],
  value2: ["value 2", "option2 value"],
  option3: ["option 3", "option3 name", "option3"],
  value3: ["value 3", "option3 value"],
  sku: ["sku", "variant sku", "barcode"],
  price: ["price", "variant price", "mrp"],
  before: ["variant compare at price", "compare at price", "compareat price"],
  discount: ["discount"],
  cost: ["cost", "cost per item", "cost price"],
  stock: ["stock", "variant inventory qty", "quantity", "inventory quantity", "qty"],
} as const;
type Column = keyof typeof COLUMNS;
type Row = Partial<Record<Column, string>> & { line: number };

const heading = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function readRows(csv: string): Row[] {
  const [head, ...body] = parseCsv(csv);
  if (!head || body.length === 0) throw Errors.validation("The file needs a row of headings and at least one product");
  if (body.length > MAX_ROWS) throw Errors.validation(`The file has more than ${MAX_ROWS} rows. Split it and import the parts.`);
  const at = new Map<number, Column>();
  for (const [column, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    const i = head.cells.findIndex((h) => names.includes(heading(h)));
    if (i >= 0) at.set(i, column);
  }
  const found = new Set(at.values());
  if (!found.has("title") && !found.has("sku") && !found.has("id")) throw Errors.validation("The file needs a Title column (or an SKU column, to change products you already have)");
  return body.map(({ line, cells }) => {
    const row: Row = { line };
    for (const [i, column] of at) if (cells[i]) row[column] = cells[i];
    return row;
  });
}

/** Rows of one product together, in the order the file first names each. */
function groupRows(rows: Row[]): Row[][] {
  const groups = new Map<string, Row[]>();
  let last = "";
  for (const row of rows) {
    const name = row.id ? `id:${row.id}` : row.handle ? `handle:${row.handle}` : row.title ? `title:${row.title.toLowerCase()}` : "";
    // A row that names no product belongs to the one above it, unless it is a bare SKU (a price list).
    const key = name || (last && row.value1 ? last : row.sku ? `sku:${row.sku}` : last);
    if (!key) continue;
    if (name) last = key;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

/** "Rs 1,250.50" is 1250.5; undefined for an empty cell; NaN for text. */
function number(cell: string | undefined): number | undefined {
  if (cell === undefined) return undefined;
  const match = cell.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

/** Shopify descriptions are HTML; ours are plain text. */
function plain(text: string): string {
  if (!/<[a-z][^>]*>/i.test(text)) return text;
  return text
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

const list = (cell: string | undefined, sep: RegExp) => (cell ? cell.split(sep).map((s) => s.trim()).filter(Boolean) : []);
const first = (rows: Row[], c: Column) => rows.find((r) => r[c] !== undefined)?.[c];

type Doc = HydratedDocument<ProductDocument>;
export interface ImportEntry {
  line: number;
  title: string;
  action: "create" | "update" | "error";
  problem: string | null;
  variants: number;
  price: number | null;
}
type Planned = ImportEntry & { productId?: string; input?: ProductInput };

/** The discount a product's rows ask for, and each row's full price. */
function pricesOf(rows: Row[]): { mrp: (number | undefined)[]; discount?: { type: "amount" | "percent"; value: number } | null } {
  const price = rows.map((r) => number(r.price));
  const before = rows.map((r) => number(r.before));
  const typed = first(rows, "discount");
  if (typed !== undefined) {
    const value = number(typed)!;
    return { mrp: price, discount: value > 0 ? { type: typed.includes("%") ? "percent" : "amount", value } : value === 0 ? null : { type: "amount", value } };
  }
  // "Compare at" is the price before a cut. One discount covers all variants here, so it is kept when it is the same for all.
  if (before.some((b, i) => b !== undefined && price[i] !== undefined && b > price[i]!)) {
    const off = rows.map((_, i) => Math.round(((before[i] ?? price[i] ?? 0) - (price[i] ?? 0)) * 100) / 100);
    const percent = rows.map((_, i) => (before[i] ? Math.round((off[i] / before[i]!) * 100) : 0));
    if (off.every((o) => o === off[0])) return { mrp: before, discount: { type: "amount", value: off[0] } };
    if (percent.every((p) => p === percent[0]) && rows.every((_, i) => Math.abs(before[i]! * (1 - percent[0] / 100) - price[i]!) < 0.01)) return { mrp: before, discount: { type: "percent", value: percent[0] } };
  }
  return { mrp: price };
}

function planOne(rows: Row[], current: Doc | null, knownCategories: Set<string>): Planned {
  const top = rows[0];
  const title = first(rows, "title") ?? current?.title ?? "";
  const entry: Planned = { line: top.line, title: title || (top.sku ?? top.id ?? ""), action: current ? "update" : "create", problem: null, variants: 0, price: null };
  const fail = (problem: string): Planned => ({ ...entry, action: "error", problem });

  if (!current && !title) return fail(top.sku ? `No product has the SKU ${top.sku}, and the row has no title to add one` : "The product has no title");
  const statusText = first(rows, "status")?.toLowerCase();
  if (statusText && !PRODUCT_STATUSES.includes(statusText as ProductStatus)) return fail(`"${statusText}" is not a status. Use active, draft or archived.`);
  for (const [column, name] of [["price", "price"], ["cost", "cost"], ["stock", "stock"], ["before", "compare-at price"]] as const) {
    const bad = rows.find((r) => Number.isNaN(number(r[column])));
    if (bad) return fail(`Line ${bad.line}: "${bad[column]}" is not a ${name}`);
  }

  // Shopify adds rows that hold only another picture.
  const sold = rows.filter((r) => r.value1 !== undefined || r.price !== undefined || r.sku !== undefined || r.stock !== undefined || r.cost !== undefined);
  const lines = sold.length ? sold : [top];
  const names = (["option1", "option2", "option3"] as const).map((c) => first(rows, c)).filter((n): n is string => !!n);
  // A Shopify product without options says "Title" / "Default Title".
  const plainProduct = names.length === 0 || (names.length === 1 && names[0] === "Title" && first(rows, "value1") === "Default Title");
  if (names.length === 0 && lines.some((r) => r.value1)) return fail("The options have values but no name. Fill in the Option 1 column.");

  const { mrp, discount } = pricesOf(lines);
  const kept = current ? discountOf(current) : null;
  const d = discount === undefined ? kept : discount;
  const images = [...new Set(rows.flatMap((r) => list(r.images, /[;\s]+|,(?=\s*https?:)/)))];
  const description = first(rows, "description");
  const base = {
    title,
    description: description === undefined ? (current?.description ?? "") : plain(description).slice(0, 5000),
    images: images.length ? images.slice(0, 10) : (current?.images ?? []),
    tags: first(rows, "tags") === undefined ? (current?.tags ?? []) : [...new Set(list(first(rows, "tags"), /[;,]/))],
    taxable: current?.taxable !== false,
    ...(statusText ? { status: statusText } : {}),
    ...(first(rows, "category") ? { category: first(rows, "category") } : current?.categoryId ? { categoryId: current.categoryId.toString() } : { category: current?.category ?? "Other" }),
    discountType: d?.type ?? null,
    discountValue: d?.value ?? null,
  };
  if (images.length > 10) entry.problem = "Only the first 10 pictures are kept";

  let body: Record<string, unknown>;
  if (current?.variants.length && plainProduct) {
    // A price list by SKU for a product with options: change those variants and leave the rest.
    const variants = current.variants.map((v) => ({ id: v._id.toString(), values: [...v.values], actualPrice: Number(v.actualPrice.toString()), sku: v.sku ?? null, costPrice: v.costPrice ? Number(v.costPrice.toString()) : null, image: v.image, stock: undefined as number | undefined }));
    for (const [i, r] of lines.entries()) {
      const v = variants.find((x) => x.sku && x.sku === r.sku);
      if (!v) return fail(`Line ${r.line}: ${title} has options, so give the row an SKU it knows or its option values`);
      if (mrp[i] !== undefined) v.actualPrice = mrp[i]!;
      if (r.cost !== undefined) v.costPrice = number(r.cost)!;
      if (r.stock !== undefined) v.stock = number(r.stock);
    }
    body = { ...base, options: current.options, variants };
  } else if (plainProduct) {
    if (lines.length > 1) return fail("The same product is there more than once. Give the rows options, such as Size, or remove one.");
    const [r] = lines;
    const price = mrp[0] ?? (current ? Number((current.actualPrice ?? current.price ?? 0).toString()) : undefined);
    if (price === undefined) return fail("The product has no price");
    body = { ...base, actualPrice: price, ...(r.sku ? { sku: r.sku } : {}), ...(r.cost !== undefined ? { costPrice: number(r.cost) } : {}), ...(r.stock !== undefined ? { stock: number(r.stock) } : {}) };
  } else {
    if (current?.variants.length && (current.options.length !== names.length || current.options.some((o, i) => o.name.toLowerCase() !== names[i].toLowerCase()))) {
      return fail(`${title} already has the options ${current.options.map((o) => o.name).join(", ")}. Use the same ones.`);
    }
    const options = names.map((name, i) => ({ name: current?.options[i]?.name ?? name, values: [...(current?.options[i]?.values ?? [])] }));
    // Variants the file does not mention stay.
    const variants: Record<string, unknown>[] = (current?.variants ?? []).map((v) => ({ id: v._id.toString(), values: [...v.values], actualPrice: Number(v.actualPrice.toString()), sku: v.sku ?? null, costPrice: v.costPrice ? Number(v.costPrice.toString()) : null, image: v.image }));
    const seen = new Set<string>();
    for (const [i, r] of lines.entries()) {
      const values = (["value1", "value2", "value3"] as const).slice(0, names.length).map((c) => r[c]);
      if (values.some((v) => !v)) return fail(`Line ${r.line}: a value is missing for ${names[values.findIndex((v) => !v)]}`);
      const exact = (values as string[]).map((v, k) => {
        const same = options[k].values.find((x) => x.toLowerCase() === v.toLowerCase());
        if (!same) options[k].values.push(v);
        return same ?? v;
      });
      const id = exact.join("\u0000");
      if (seen.has(id)) return fail(`Line ${r.line}: "${exact.join(", ")}" is there twice`);
      seen.add(id);
      const old = variants.find((v) => (v.values as string[]).join("\u0000") === id);
      const price = mrp[i] ?? (old?.actualPrice as number | undefined);
      if (price === undefined) return fail(`Line ${r.line}: "${exact.join(", ")}" has no price`);
      const next = { ...(old ?? { values: exact }), actualPrice: price, ...(r.sku ? { sku: r.sku } : {}), ...(r.cost !== undefined ? { costPrice: number(r.cost) } : {}), ...(r.stock !== undefined ? { stock: number(r.stock) } : {}) };
      if (old) variants[variants.indexOf(old)] = next;
      else variants.push(next);
    }
    body = { ...base, options, variants };
  }

  const parsed = productInputSchema.safeParse(JSON.parse(JSON.stringify(body)));
  if (!parsed.success) return fail(problemText(parsed.error));
  if (first(rows, "category") && !knownCategories.has(normalizeCategoryName(first(rows, "category")!))) entry.problem ??= `Adds the category ${first(rows, "category")}`;
  const variantPrices = parsed.data.variants?.map((v) => v.actualPrice);
  return { ...entry, title: parsed.data.title, productId: current?._id.toString(), input: parsed.data, variants: parsed.data.variants?.length ?? 0, price: variantPrices?.length ? Math.min(...variantPrices) : (parsed.data.actualPrice ?? null) };
}

/** What the file would do to each product in it. Matches a product by id, then SKU, then exact title. */
async function plan(storeId: string, groups: Row[][]): Promise<Planned[]> {
  const ids = groups.map((g) => first(g, "id")).filter((x): x is string => !!x && Types.ObjectId.isValid(x));
  const skus = groups.flat().map((r) => r.sku).filter((x): x is string => !!x);
  const titles = groups.map((g) => first(g, "title")).filter((x): x is string => !!x);
  const [docs, categories] = await Promise.all([
    Product.find({ storeId, $or: [{ _id: { $in: ids } }, { sku: { $in: skus } }, { "variants.sku": { $in: skus } }, { title: { $in: titles } }] }),
    Category.find({ storeId }).select("normalizedName"),
  ]);
  const byId = new Map(docs.map((d) => [d._id.toString(), d]));
  const bySku = new Map(docs.flatMap((d) => [d.sku, ...d.variants.map((v) => v.sku)].filter((s): s is string => !!s).map((s) => [s, d] as const)));
  const byTitle = new Map(docs.map((d) => [d.title.toLowerCase(), d]));
  const known = new Set(categories.map((c) => c.normalizedName));

  const claimed = new Map<string, number>();
  return groups.map((g) => {
    const id = first(g, "id");
    const title = first(g, "title");
    const current = (id ? byId.get(id) : undefined) ?? g.map((r) => (r.sku ? bySku.get(r.sku) : undefined)).find(Boolean) ?? (title ? byTitle.get(title.toLowerCase()) : undefined) ?? null;
    const planned = planOne(g, current, known);
    if (planned.action === "error") return planned;
    // The same SKU on two products in one file.
    for (const r of g) {
      if (!r.sku) continue;
      const other = claimed.get(r.sku);
      if (other !== undefined && other !== g[0].line) return { ...planned, action: "error" as const, problem: `Line ${r.line}: the SKU ${r.sku} is also on line ${other}` };
      claimed.set(r.sku, g[0].line);
    }
    return planned;
  });
}

const view = ({ line, title, action, problem, variants, price }: Planned): ImportEntry => ({ line, title, action, problem, variants, price });

export const catalogImport = {
  async preview(storeId: string, csv: string) {
    const planned = await plan(storeId, groupRows(readRows(csv)));
    const of = (a: ImportEntry["action"]) => planned.filter((p) => p.action === a);
    const adding = of("create").length;
    const { definition } = await planService.getTenantPlan(storeId);
    const room = Math.max(0, definition.maxProducts - (await planService.countProducts(storeId)));
    return {
      total: planned.length,
      create: adding,
      update: of("update").length,
      errors: of("error").length,
      /** Products in the file beyond what the plan still allows; 0 when all fit. */
      overPlan: Math.max(0, adding - room),
      // What needs a look first.
      rows: [...of("error"), ...planned.filter((p) => p.action !== "error")].slice(0, PREVIEW_ROWS).map(view),
    };
  },

  /** Saves the next PART products from `offset`. The file is read the same way each time, so the parts never overlap. */
  async run(storeId: string, userId: string, csv: string, offset: number) {
    const groups = groupRows(readRows(csv));
    const planned = await plan(storeId, groups.slice(offset, offset + PART));
    const result = { total: groups.length, done: Math.min(groups.length, offset + PART), created: 0, updated: 0, failed: [] as { line: number; title: string; problem: string }[] };
    for (const p of planned) {
      if (p.action === "error" || !p.input) {
        result.failed.push({ line: p.line, title: p.title, problem: p.problem ?? "Could not be read" });
        continue;
      }
      try {
        if (p.productId) {
          await productService.update(storeId, p.productId, p.input, userId, "import");
          result.updated++;
        } else {
          await productService.create(storeId, p.input, userId, "import");
          result.created++;
        }
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        result.failed.push({ line: p.line, title: p.title, problem: err.detail ?? err.message });
      }
    }
    return result;
  },

  /** Every product as a file this same import reads back. */
  async export(storeId: string, status?: ProductStatus): Promise<string> {
    const docs = await Product.find({ storeId, ...(status === "active" ? { status: { $nin: ["draft", "archived"] } } : status ? { status } : {}) }).sort({ title: 1, _id: 1 });
    const locationId = await inventoryService.getDefaultLocationId(prisma, storeId);
    const stock = await inventoryService.getVariantTotals(prisma, storeId, docs.flatMap((d) => sellablesOf(d)).map((s) => s.variantId), locationId);
    const rows = docs.flatMap((d) => {
      const off = discountOf(d);
      return sellablesOf(d).map((s, i) => {
        const v = d.variants[i];
        const options = [0, 1, 2].flatMap((k) => [v ? d.options[k]?.name : undefined, v?.values[k]]);
        const top = i === 0;
        return [d._id.toString(), d.title, top ? d.description : "", top ? d.category : "", top ? statusOf(d) : "", top ? d.tags.join("; ") : "", top ? d.images.join("; ") : "", ...options, s.sku, s.unitMrp, top && off ? (off.type === "percent" ? `${off.value}%` : off.value) : "", s.unitCost, stock.get(s.variantId) ?? 0];
      });
    });
    return toCsv(["ID", "Title", "Description", "Category", "Status", "Tags", "Images", "Option 1", "Value 1", "Option 2", "Value 2", "Option 3", "Value 3", "SKU", "Price", "Discount", "Cost", "Stock"], rows);
  },
};
