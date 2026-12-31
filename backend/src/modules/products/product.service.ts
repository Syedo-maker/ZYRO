import { Types, HydratedDocument } from "mongoose";
import { FOR_SALE, Product, ProductDocument, priceOf, sellableOf, sellablesOf, statusOf, type ProductStatus } from "../../models/Product.model";
import { computePrices, priceProblem } from "../../lib/prices";
import { AiGeneratedContent } from "../../models/AiGeneratedContent.model";
import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { indexProductInBackground } from "../../lib/recommendationClient";
import { planService } from "../billing/plan.service";
import { inventoryService, type StockReason } from "../inventory/inventory.service";
import { ratingsFor, reviewService } from "../reviews/review.service";
import { discountFromInput, mrpOf, type ProductInput, type ListProductsQuery } from "./product.validation";
import { forgetVocabulary, runLadder, semanticIds, type SearchOutcome } from "../search/search.service";
import { normalise } from "../search/search.query";
import { recordSearchTerm } from "../search/search.terms";
import { collectionService } from "../collections/collection.service";
import { assertSkusFree, buildVariants, type VariantDraft } from "./product.variants";
import { categoryService } from "../categories/category.service";

interface Rating {
  averageRating: number;
  reviewCount: number;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Doc = HydratedDocument<ProductDocument>;

/** `stock` is what the shop can send now (its default location), by variant. */
function toPublicProduct(doc: Doc, stock: Map<string, number>, rating?: Rating, aiDescriptionStatus: "draft" | "published" | null = null) {
  const sold = sellablesOf(doc);
  const inStock = (variantId: string) => stock.get(variantId) ?? 0;
  return {
    id: doc._id.toString(),
    storeId: doc.storeId,
    title: doc.title,
    description: doc.description,
    ...(() => {
      const p = priceOf(doc);
      return {
        actualPrice: p.actual,
        discountType: p.discount?.type ?? null,
        discountValue: p.discount?.value ?? null,
        discountAmount: p.discountAmount,
        salePrice: p.sale,
        discountPercent: p.percentOff,
        /** Before the discount modes: the discounted price (what customers pay), or null. Kept for older callers. */
        discountPrice: p.discount ? p.sale : null,
        /** The price before the three; the sale price. Kept for older callers. */
        price: p.sale,
      };
    })(),
    stock: sold.reduce((n, s) => n + inStock(s.variantId), 0),
    status: statusOf(doc),
    options: (doc.options ?? []).map((o) => ({ name: o.name, values: [...o.values] })),
    /** Empty for a product sold in one form. The product's own prices are then those of the cheapest. */
    variants: doc.variants?.length
      ? sold.map((s, i) => ({ id: s.variantId, title: s.variantTitle!, values: [...doc.variants[i].values], actualPrice: s.unitMrp, salePrice: s.unitPrice, sku: s.sku, image: doc.variants[i].image ?? null, stock: inStock(s.variantId) }))
      : [],
    /** Whether the options have different prices: show "From". */
    priceVaries: sold.some((s) => s.unitPrice !== sold[0].unitPrice),
    sku: doc.sku ?? null,
    taxable: doc.taxable !== false,
    categoryId: doc.categoryId?.toString() ?? null,
    category: doc.category,
    images: doc.images,
    tags: doc.tags ?? [],
    seoTitle: doc.seoTitle ?? null,
    seoDescription: doc.seoDescription ?? null,
    // Computed on read from the published reviews (never stored on the product).
    averageRating: rating?.averageRating ?? null,
    reviewCount: rating?.reviewCount ?? 0,
    // Only resolved for a single product (get()); a plain null in list() avoids an extra
    // lookup per row on a page of results, and the catalog grid has nowhere to show it anyway.
    aiDescriptionStatus,
  };
}

/** For the shop's own people: with what each costs, and what is kept at other locations. */
function toOwnerProduct(doc: Doc, stock: Map<string, number>, everywhere: Map<string, number>, showCost: boolean, aiStatus: "draft" | "published" | null = null) {
  const view = toPublicProduct(doc, stock, undefined, aiStatus);
  const cost = (c?: Types.Decimal128) => (showCost && c ? Number(c.toString()) : null);
  const elsewhere = (id: string) => (everywhere.get(id) ?? 0) - (stock.get(id) ?? 0);
  return {
    ...view,
    costPrice: cost(doc.costPrice),
    stockElsewhere: sellablesOf(doc).reduce((n, s) => n + elsewhere(s.variantId), 0),
    variants: view.variants.map((v, i) => ({ ...v, costPrice: cost(doc.variants[i].costPrice), stockElsewhere: elsewhere(v.id) })),
    updatedAt: doc.updatedAt,
  };
}

/** Units of everything these products are sold as, at the default location. */
async function stockOf(storeId: string, docs: Doc[]): Promise<Map<string, number>> {
  const ids = docs.flatMap((d) => sellablesOf(d)).map((s) => s.variantId);
  if (ids.length === 0) return new Map();
  return inventoryService.getVariantTotals(prisma, storeId, ids, await inventoryService.getDefaultLocationId(prisma, storeId));
}

async function toOwnerProducts(storeId: string, docs: Doc[], showCost: boolean) {
  const ids = docs.flatMap((d) => sellablesOf(d)).map((s) => s.variantId);
  const [stock, everywhere] = await Promise.all([stockOf(storeId, docs), inventoryService.getVariantTotals(prisma, storeId, ids)]);
  return docs.map((d) => toOwnerProduct(d, stock, everywhere, showCost));
}

/** The one place this reads AiGeneratedContent, so a list page never pays for N extra lookups. */
async function aiDescriptionStatusOf(doc: HydratedDocument<ProductDocument>): Promise<"draft" | "published" | null> {
  if (!doc.aiDescriptionId) return null;
  const content = await AiGeneratedContent.findOne({ _id: doc.aiDescriptionId, storeId: doc.storeId }).select("status");
  return content?.status ?? null;
}

/**
 * Splits the API payload into the catalog fields (MongoDB) and the stock targets (Postgres), and puts
 * the product in its category: always by id, with the category's own name copied alongside.
 */
async function splitInput(storeId: string, input: ProductInput, current: Doc | null) {
  const { stock, costPrice, categoryId, category, actualPrice, discountType, discountValue, discountPrice, price, options, variants, sku, ...rest } = input;

  // Not mentioned: as they are. A caller that knows nothing of options cannot remove them by saving.
  const kept = options === undefined && variants === undefined && !!current?.variants.length;
  const built = kept
    ? {
        options: current.options,
        variants: current.variants.map(
          (v): VariantDraft => ({ _id: v._id, values: v.values, actualPrice: Number(v.actualPrice.toString()), sku: v.sku, costPrice: v.costPrice ? Number(v.costPrice.toString()) : undefined, image: v.image })
        ),
      }
    : buildVariants(input, current);
  const has = built.variants.length > 0;

  const priced = { ...input, variants: has ? built.variants : undefined };
  const discount = discountFromInput(priced);
  const problem = priceProblem(mrpOf(priced)!, discount);
  if (problem) throw Errors.validation(problem);
  const prices = computePrices(mrpOf(priced)!, discount);

  await assertSkusFree(storeId, has ? built.variants.map((v) => v.sku) : [sku], current?._id.toString());
  const resolved = await categoryService.resolveForProduct(storeId, { categoryId, category }, current?.categoryId?.toString());

  const targets: { variantId?: string; target: number }[] = has
    ? kept
      ? []
      : built.variants.flatMap((v, i) => (variants![i].stock === undefined ? [] : [{ variantId: v._id.toString(), target: variants![i].stock! }]))
    : stock === undefined
      ? []
      : [{ target: stock }];
  return {
    targets,
    catalog: {
      ...rest,
      options: built.options,
      variants: built.variants,
      categoryId: resolved.id,
      category: resolved.name,
      actualPrice: prices.actual,
      salePrice: prices.sale,
      ...(prices.discount ? { discountType: prices.discount.type, discountValue: prices.discount.value } : {}),
      ...(!has && costPrice != null ? { costPrice } : {}),
      ...(!has && sku != null ? { sku } : {}),
    },
    /**
     * Removed on an edit: the discount when none was sent (the form always sends the price fields, an
     * empty discount meaning there is none), the SKU and cost when emptied or once there are variants, and the
     * older price shapes (the single price, and the discounted price from before the discount modes).
     */
    unset: { price: 1, discountPrice: 1, ...(prices.discount ? {} : { discountType: 1, discountValue: 1 }), ...(has || sku === null ? { sku: 1 } : {}), ...(has || costPrice === null ? { costPrice: 1 } : {}) } as Record<string, 1>,
  };
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

/** Brings the default location to these counts, and empties the rows of options the product no longer has. */
async function saveStock(storeId: string, doc: Doc, targets: { variantId?: string; target: number }[], type: "INITIAL" | "ADJUSTMENT", userId?: string, reason: StockReason = "product_edit") {
  const productId = doc._id.toString();
  await prisma.$transaction(async (tx) => {
    const locationId = await inventoryService.getDefaultLocationId(tx, storeId);
    if (type === "ADJUSTMENT") await inventoryService.clearVariants(tx, { tenantId: storeId, productId, keep: sellablesOf(doc).map((s) => s.variantId), userId });
    for (const t of targets) await inventoryService.setQuantity(tx, { tenantId: storeId, locationId, productId, variantId: t.variantId ?? productId, target: t.target, type, reason, userId });
  });
}

export const productService = {
  /**
   * Browse and search the public catalog.
   * - `q` searches with MongoDB's text index (title outranks category outranks description) and
   *   ranks by relevance. If the text search finds nothing (a partial word such as "cer" for
   *   "Ceramic", where text search only matches whole words), it falls back to a case-insensitive
   *   "contains" match on title and category, ordered by title.
   * - Filters: category, price range, and in-stock only (stock lives in Postgres, so the ids with
   *   stock are looked up there first). Sorting: relevance, newest, price, or title.
   * - Each product carries its average rating and review count, computed on read for the page.
   */
  async list(storeId: string, query: ListProductsQuery) {
    const collection = query.collection ? await collectionService.forShop(storeId, query.collection) : null;
    const { docs, total, outcome } = await this.find(storeId, query, collection ? { ...FOR_SALE, $and: [collection.filter] } : FOR_SALE, query.q ? null : collection?.order);
    const [stock, ratings] = await Promise.all([stockOf(storeId, docs), ratingsFor(storeId, docs.map((d) => d._id.toString()))]);
    return {
      data: docs.map((d) => toPublicProduct(d, stock, ratings.get(d._id.toString()))),
      pagination: { total, limit: query.limit, offset: query.offset },
      // Only present for a search, and only when the words searched for were not the words typed,
      // so the storefront can say "Showing results for ..." rather than quietly changing the query.
      ...(outcome && (outcome.correctedTo || outcome.alsoSearched.length > 0 || outcome.step === "semantic")
        ? { interpretation: { step: outcome.step, correctedTo: outcome.correctedTo, changes: outcome.changes, alsoSearched: outcome.alsoSearched } }
        : {}),
    };
  },

  /** The shop's own list: drafts and archived products too, unless one status is asked for. */
  async listForOwner(storeId: string, query: ListProductsQuery & { status?: ProductStatus }, showCost: boolean) {
    const scope = query.status === "active" ? FOR_SALE : query.status ? { status: query.status } : {};
    // Someone at the shop types a name or a SKU to reach that product: those that hold every word come
    // alone. Only when there are none do the looser matches help.
    const words = query.q?.trim().split(/\s+/).slice(0, 10) ?? [];
    const every = { $and: words.map((w) => ({ $or: ["title", "category", "sku", "variants.sku", "tags"].map((field) => ({ [field]: new RegExp(escapeRegex(w), "i") })) })) };
    const literal = words.length > 0 && words[0] !== "" && (await Product.exists({ storeId, ...scope, ...every }));
    const { docs, total } = literal
      ? await this.find(storeId, { ...query, q: undefined, sort: !query.sort || query.sort === "relevance" ? "title" : query.sort }, { ...scope, ...every })
      : await this.find(storeId, { ...query, exact: true }, scope);
    return { data: await toOwnerProducts(storeId, docs, showCost), pagination: { total, limit: query.limit, offset: query.offset } };
  },

  /** The search behind both lists. `scope` says which statuses may be found; `order` is a collection's own order, kept unless another is asked for. */
  async find(storeId: string, query: ListProductsQuery, scope: Record<string, unknown>, order: string[] | null = null) {
    const filter: Record<string, unknown> = { storeId, ...scope };
    if (query.category) filter.category = query.category;
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const price: Record<string, Types.Decimal128> = {};
      if (query.minPrice !== undefined) price.$gte = Types.Decimal128.fromString(query.minPrice.toFixed(2));
      if (query.maxPrice !== undefined) price.$lte = Types.Decimal128.fromString(query.maxPrice.toFixed(2));
      // What customers pay.
      filter.salePrice = price;
    }
    if (query.inStock) {
      const rows = await prisma.inventoryLevel.groupBy({
        by: ["productId"],
        where: { tenantId: storeId, locationId: await inventoryService.getDefaultLocationId(prisma, storeId) },
        _sum: { quantity: true },
        having: { quantity: { _sum: { gt: 0 } } },
      });
      filter._id = { $in: rows.filter((r) => Types.ObjectId.isValid(r.productId)).map((r) => new Types.ObjectId(r.productId)) };
    }

    // Part F: a typo or a Roman Urdu word is tried against the store's own vocabulary before
    // giving up, so "ceramik" and "ketli" find something. No AI is involved at any rung.
    let effective: Record<string, unknown> = filter;
    let outcome: SearchOutcome | null = null;
    /** An order `$in` does not preserve: a collection's own, or how close a semantic search ranked them. */
    let keptOrder = order;
    if (query.q) {
      // Counted for the keyword source behind AI product suggestions. Never awaited: a shopper's
      // results do not wait on analytics, and nothing personal is stored (search.terms.ts).
      // Not for an exact search: that is the same words asked again, or the owner looking for a product in
      // the dashboard, and neither is a new shopper looking for something.
      if (!query.exact) recordSearchTerm(storeId, query.q, query.category);
      outcome = await runLadder(storeId, query.q, filter, { exact: query.exact });
      if (outcome.filter) {
        effective = outcome.filter;
      } else if (query.exact) {
        effective = { ...filter, _id: { $in: [] } }; // taken literally: no meaning search either
      } else {
        // The words found nothing. Last resort: products that mean something like the query. The
        // ids are re-filtered against this store below, so a wrong answer still cannot cross stores.
        const ids = (await semanticIds(storeId, query.q))?.filter((id) => Types.ObjectId.isValid(id)) ?? [];
        effective = ids.length > 0 ? { ...filter, _id: { $in: ids.map((id) => new Types.ObjectId(id)) } } : { ...filter, _id: { $in: [] } };
        if (ids.length > 0) {
          outcome = { ...outcome, step: "semantic" };
          keptOrder = ids;
        }
      }
    }

    const wanted = query.sort ?? "relevance";
    const ranked = Boolean(outcome?.ranked) && wanted === "relevance";
    const sort: Record<string, 1 | -1 | { $meta: "textScore" }> = ranked
      ? { score: { $meta: "textScore" }, _id: -1 }
      : wanted === "price_asc"
        ? { salePrice: 1, _id: 1 }
        : wanted === "price_desc"
          ? { salePrice: -1, _id: -1 }
          : wanted === "title" || (outcome !== null && !outcome.ranked && wanted === "relevance")
            ? { title: 1, _id: 1 }
            : { createdAt: -1, _id: -1 };

    // Those few hundred at most are ordered here instead. Any other sort the shopper picked wins.
    const keepOrder = keptOrder !== null && wanted === "relevance";
    const [docs, total] = await Promise.all([
      keepOrder
        ? Product.find(effective)
            .collation({ locale: "en", strength: 2 })
            .then((found) => {
              const rank = new Map(keptOrder!.map((id, i) => [id, i]));
              return found
                .sort((a, b) => (rank.get(a._id.toString()) ?? Infinity) - (rank.get(b._id.toString()) ?? Infinity))
                .slice(query.offset, query.offset + query.limit);
            })
        : Product.find(effective, ranked ? { score: { $meta: "textScore" } } : undefined)
            .collation({ locale: "en", strength: 2 })
            .sort(sort)
            .skip(query.offset)
            .limit(query.limit),
      Product.countDocuments(effective),
    ]);

    return { docs, total, outcome };
  },

  /**
   * The store's categories, for its menus: how many products each holds and one product's picture to show it by.
   * Biggest first, then by name.
   */
  async categories(storeId: string) {
    const rows = await Product.aggregate<{ _id: string; count: number; image: string | null }>([
      { $match: { storeId, ...FOR_SALE } },
      // $max passes over products without a picture, and gives the same one every time.
      { $group: { _id: "$category", count: { $sum: 1 }, image: { $max: { $arrayElemAt: ["$images", 0] } } } },
      { $sort: { count: -1, _id: 1 } },
    ]);
    return rows.map((r) => ({ name: r._id, count: r.count, image: r.image ?? null }));
  },

  /** Search-box suggestions: products with a title word that starts with what was typed. */
  /**
   * Search-as-you-type. A prefix match first, because that is what someone half-way through a word
   * wants. Only if nothing starts with what they typed does it try the full ladder, so a shopper who
   * typed "ketli" or misspelt a word still sees suggestions instead of an empty box (Part F).
   */
  async suggest(storeId: string, q: string) {
    const present = (docs: { _id: Types.ObjectId; title: string; category: string }[]) =>
      docs.map((d) => ({ id: d._id.toString(), title: d.title, category: d.category }));

    // A query of only punctuation normalises to nothing. Without this guard the prefix pattern would
    // be an empty one, which matches every title, so a shopper typing "(.*" would get the whole shop.
    const cleaned = normalise(q);
    if (!cleaned) return [];

    const startsWith = new RegExp(`(^|\\s)${escapeRegex(cleaned)}`, "i");
    const prefix = await Product.find({ storeId, ...FOR_SALE, title: startsWith }).sort({ title: 1 }).limit(8).select("title category");
    if (prefix.length > 0) return present(prefix);

    const outcome = await runLadder(storeId, q, { storeId, ...FOR_SALE });
    if (!outcome.filter) return [];
    const docs = await Product.find(outcome.filter, outcome.ranked ? { score: { $meta: "textScore" } } : undefined)
      .sort(outcome.ranked ? { score: { $meta: "textScore" }, _id: -1 } : { title: 1 })
      .limit(8)
      .select("title category");
    return present(docs);
  },
  async create(storeId: string, input: ProductInput, userId?: string, reason?: StockReason) {
    // The plan limit first, so a product the plan refuses never creates a category on its way out.
    if (input.status !== "archived") await planService.assertCanAddProduct(storeId);
    const { targets, catalog } = await splitInput(storeId, input, null);

    let doc;
    try {
      doc = await Product.create({ storeId, ...catalog });
    } catch (err) {
      if (isDuplicateKey(err)) throw Errors.validation("That SKU is already used by another product");
      throw err;
    }

    try {
      // Every variant gets a stock row, at 0 when no count was given.
      const given = new Map(targets.map((t) => [t.variantId ?? doc._id.toString(), t.target]));
      await saveStock(storeId, doc, sellablesOf(doc).map((s) => ({ variantId: s.variantId, target: given.get(s.variantId) ?? 0 })), "INITIAL", userId, reason);
    } catch (err) {
      // Catalog and inventory live in different databases, so undo the product rather than
      // leave one that has no stock record.
      await Product.deleteOne({ _id: doc._id, storeId });
      throw err;
    }
    indexProductInBackground(storeId, doc._id.toString());
    // A new product should be findable by a typo straight away, not after the word list expires.
    void forgetVocabulary(storeId);
    return (await toOwnerProducts(storeId, [doc], true))[0];
  },

  /**
   * Several products by id, in the order the ids were given (similarity order for callers such as
   * recommendations), with stock and rating like a catalog row. Ids that do not exist in this
   * store, or are not valid ids, are simply absent from the result.
   */
  async getMany(storeId: string, ids: string[]) {
    const valid = ids.filter((id) => Types.ObjectId.isValid(id));
    if (valid.length === 0) return [];
    const docs = await Product.find({ _id: { $in: valid }, storeId, ...FOR_SALE });
    const byId = new Map(docs.map((d) => [d._id.toString(), d]));
    const found = valid.filter((id) => byId.has(id));
    const [stock, ratings] = await Promise.all([stockOf(storeId, docs), ratingsFor(storeId, found)]);
    return found.map((id) => toPublicProduct(byId.get(id)!, stock, ratings.get(id)));
  },

  async get(storeId: string, productId: string) {
    if (!Types.ObjectId.isValid(productId)) throw Errors.notFound("Product");
    const doc = await Product.findOne({ _id: productId, storeId, ...FOR_SALE });
    if (!doc) throw Errors.notFound("Product");
    const [stock, rating, aiDescriptionStatus] = await Promise.all([stockOf(storeId, [doc]), ratingsFor(storeId, [productId]), aiDescriptionStatusOf(doc)]);
    return toPublicProduct(doc, stock, rating.get(productId), aiDescriptionStatus);
  },

  /** One product for the shop's own people, whatever its status. */
  async getForOwner(storeId: string, productId: string, showCost: boolean) {
    if (!Types.ObjectId.isValid(productId)) throw Errors.notFound("Product");
    const doc = await Product.findOne({ _id: productId, storeId });
    if (!doc) throw Errors.notFound("Product");
    const [[view], aiDescriptionStatus] = await Promise.all([toOwnerProducts(storeId, [doc], showCost), aiDescriptionStatusOf(doc)]);
    return { ...view, aiDescriptionStatus };
  },

  async update(storeId: string, productId: string, input: ProductInput, userId?: string, reason?: StockReason) {
    if (!Types.ObjectId.isValid(productId)) throw Errors.notFound("Product");
    const before = await Product.findOne({ _id: productId, storeId });
    if (!before) throw Errors.notFound("Product");
    // Back from the archive counts towards the plan again.
    if (statusOf(before) === "archived" && input.status && input.status !== "archived") await planService.assertCanAddProduct(storeId);
    const { targets, catalog, unset } = await splitInput(storeId, input, before);

    // findOneAndUpdate (not findByIdAndUpdate/findUnique-style) so storeId is part of the
    // filter, not assumed; the same discipline as the Prisma tenant-scoping middleware.
    let doc;
    try {
      doc = await Product.findOneAndUpdate({ _id: productId, storeId }, { $set: catalog, $unset: unset }, { returnDocument: "after" });
    } catch (err) {
      if (isDuplicateKey(err)) throw Errors.validation("That SKU is already used by another product");
      throw err;
    }
    if (!doc) throw Errors.notFound("Product");

    await saveStock(storeId, doc, targets, "ADJUSTMENT", userId, reason);
    indexProductInBackground(storeId, productId);
    void forgetVocabulary(storeId);
    return (await toOwnerProducts(storeId, [doc], true))[0];
  },

  /**
   * Sets the on-hand count at the default location and nothing else, for the quick stock control on
   * the products list. Recorded as an adjustment by this user, as a full edit would record it; the
   * shop, the cart and the register read stock live, so the new count shows at once.
   */
  async setStock(storeId: string, productId: string, stock: number, userId?: string, variantId?: string) {
    if (!Types.ObjectId.isValid(productId)) throw Errors.notFound("Product");
    const doc = await Product.findOne({ _id: productId, storeId });
    if (!doc) throw Errors.notFound("Product");
    const sold = sellableOf(doc, variantId);
    if (!sold) throw Errors.validation(`Choose an option of ${doc.title}`);
    await saveStock(storeId, doc, [{ variantId: sold.variantId, target: stock }], "ADJUSTMENT", userId, "count");
    const now = await stockOf(storeId, [doc]);
    return { id: productId, variantId: sold.variantId, stock: now.get(sold.variantId) ?? 0 };
  },

  async remove(storeId: string, productId: string) {
    if (!Types.ObjectId.isValid(productId)) throw Errors.notFound("Product");
    const result = await Product.deleteOne({ _id: productId, storeId });
    if (result.deletedCount === 0) throw Errors.notFound("Product");
    // Reviews belong to the product: they go with it (unlike stock history, which past orders still need).
    await reviewService.removeForProduct(storeId, productId);
    await collectionService.forgetProducts(storeId, [productId]);
    void forgetVocabulary(storeId);
    // Inventory rows and the stock ledger are deliberately kept: past orders and audits
    // still reference this product id.
  },
};
