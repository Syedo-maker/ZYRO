import { Types, type HydratedDocument } from "mongoose";
import { Errors } from "../../errors/AppError";
import { Collection, MAX_COLLECTIONS, type CollectionDocument, type CollectionRule } from "../../models/Collection.model";
import { FOR_SALE, Product } from "../../models/Product.model";
import type { CollectionInput } from "./collection.routes";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
type Doc = HydratedDocument<CollectionDocument>;

function ruleFilter(rule: CollectionRule): Record<string, unknown> {
  const value = rule.value ?? "";
  const money = () => Types.Decimal128.fromString(Number(value).toFixed(2));
  switch (rule.field) {
    case "category":
      return { categoryId: new Types.ObjectId(value) };
    case "tag":
      return { tags: new RegExp(`^${escapeRegex(value)}$`, "i") };
    case "title":
      return { title: new RegExp(escapeRegex(value), "i") };
    case "price_below":
      return { salePrice: { $lt: money() } };
    case "price_above":
      return { salePrice: { $gt: money() } };
    case "discounted":
      return { discountType: { $exists: true } };
  }
}

/** Which products a collection holds, as a MongoDB filter to combine with the store's own. */
export function filterOf(c: Pick<CollectionDocument, "kind" | "productIds" | "match" | "rules">): Record<string, unknown> {
  if (c.kind === "chosen") return { _id: { $in: c.productIds } };
  if (c.rules.length === 0) return { _id: { $in: [] } };
  return { [c.match === "any" ? "$or" : "$and"]: c.rules.map(ruleFilter) };
}

async function find(storeId: string, id: string): Promise<Doc> {
  const doc = Types.ObjectId.isValid(id) ? await Collection.findOne({ _id: id, storeId }) : null;
  if (!doc) throw Errors.notFound("Collection");
  return doc;
}

async function present(doc: Doc) {
  const where = { storeId: doc.storeId, ...FOR_SALE, $and: [filterOf(doc)] };
  const [count, first] = await Promise.all([
    Product.countDocuments(where),
    doc.image ? null : Product.findOne({ ...where, "images.0": { $exists: true } }).sort({ createdAt: -1 }).select("images"),
  ]);
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description,
    /** The collection's own picture, or a product's. */
    image: doc.image ?? first?.images[0] ?? null,
    productCount: count,
  };
}

/** With how it is put together, for the shop's team. */
async function presentForOwner(doc: Doc) {
  return {
    ...(await present(doc)),
    ownImage: doc.image ?? null,
    kind: doc.kind,
    productIds: doc.productIds.map(String),
    match: doc.match,
    rules: doc.rules.map((r) => ({ field: r.field, value: r.value ?? null })),
    visible: doc.visible,
    updatedAt: doc.updatedAt,
  };
}

const toRow = (input: CollectionInput) => ({
  title: input.title,
  description: input.description,
  kind: input.kind,
  // Only what this kind uses is kept, so a switch from one to the other leaves nothing behind.
  productIds: input.kind === "chosen" ? [...new Set(input.productIds)] : [],
  match: input.match,
  rules: input.kind === "rules" ? input.rules.map((r) => ({ field: r.field, ...(r.value ? { value: r.value } : {}) })) : [],
  visible: input.visible,
});

async function assertTitleFree(storeId: string, title: string, exceptId?: string) {
  const same = await Collection.exists({ storeId, title: new RegExp(`^${escapeRegex(title)}$`, "i"), ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (same) throw Errors.conflict(`You already have a collection called ${title}`);
}

export const collectionService = {
  filterOf,

  /** What shoppers see: visible collections that have something in them. */
  async listPublic(storeId: string) {
    const docs = await Collection.find({ storeId, visible: true }).sort({ title: 1 }).limit(MAX_COLLECTIONS);
    return (await Promise.all(docs.map(present))).filter((c) => c.productCount > 0);
  },

  /** For the product list: the collection's own filter, and the order its products were picked in. Hidden ones answer as if they did not exist. */
  async forShop(storeId: string, id: string) {
    const doc = await find(storeId, id);
    if (!doc.visible) throw Errors.notFound("Collection");
    return { filter: filterOf(doc), order: doc.kind === "chosen" ? doc.productIds.map(String) : null };
  },

  async list(storeId: string) {
    return Promise.all((await Collection.find({ storeId }).sort({ title: 1 }).limit(MAX_COLLECTIONS)).map(presentForOwner));
  },

  async get(storeId: string, id: string) {
    const doc = await find(storeId, id);
    const chosen = new Map((await Product.find({ storeId, _id: { $in: doc.productIds } }).select("title images")).map((p) => [p._id.toString(), p]));
    return {
      ...(await presentForOwner(doc)),
      products: doc.productIds.flatMap((pid) => {
        const p = chosen.get(pid.toString());
        return p ? [{ id: p._id.toString(), title: p.title, image: p.images[0] ?? null }] : [];
      }),
    };
  },

  async create(storeId: string, input: CollectionInput) {
    if ((await Collection.countDocuments({ storeId })) >= MAX_COLLECTIONS) throw Errors.conflict(`A store can have at most ${MAX_COLLECTIONS} collections`);
    await assertTitleFree(storeId, input.title);
    return presentForOwner(await Collection.create({ storeId, ...toRow(input), ...(input.image ? { image: input.image } : {}) }));
  },

  async update(storeId: string, id: string, input: CollectionInput) {
    await find(storeId, id);
    await assertTitleFree(storeId, input.title, id);
    const doc = await Collection.findOneAndUpdate(
      { _id: id, storeId },
      { $set: { ...toRow(input), ...(input.image ? { image: input.image } : {}) }, ...(input.image ? {} : { $unset: { image: 1 } }) },
      { returnDocument: "after" }
    );
    if (!doc) throw Errors.notFound("Collection");
    return presentForOwner(doc);
  },

  async remove(storeId: string, id: string): Promise<void> {
    const { deletedCount } = await Collection.deleteOne({ _id: (await find(storeId, id))._id, storeId });
    if (deletedCount === 0) throw Errors.notFound("Collection");
  },

  /** A deleted product leaves every collection it was picked for. */
  async forgetProducts(storeId: string, ids: string[]): Promise<void> {
    await Collection.updateMany({ storeId, productIds: { $in: ids } }, { $pullAll: { productIds: ids.map((id) => new Types.ObjectId(id)) } });
  },
};
