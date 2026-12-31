import { Types } from "mongoose";
import { Errors } from "../../errors/AppError";
import { MAX_VARIANTS, Product, type ProductDocument, type ProductOption } from "../../models/Product.model";
import type { ProductInput } from "./product.validation";

/** A variant as it is about to be saved: plain numbers, and the id its stock is kept under. */
export interface VariantDraft {
  _id: Types.ObjectId;
  values: string[];
  actualPrice: number;
  sku?: string;
  costPrice?: number;
  image?: string;
}

const key = (values: string[]) => JSON.stringify(values.map((v) => v.toLowerCase()));

/**
 * The options and variants a request asks for. A variant keeps its id (and so its stock and history)
 * when the request names it, or has the same values as one the product already has; anything else is new.
 */
export function buildVariants(input: Pick<ProductInput, "options" | "variants" | "images">, current: Pick<ProductDocument, "variants"> | null): { options: ProductOption[]; variants: VariantDraft[] } {
  const known = new Map((current?.variants ?? []).map((v) => [v._id.toString(), v]));
  const byValues = new Map((current?.variants ?? []).map((v) => [key(v.values), v._id]));
  const used = new Set<string>();
  const variants = (input.variants ?? []).map((v) => {
    if (v.id && !known.has(v.id)) throw Errors.validation("One of the variants does not belong to this product");
    let id = v.id ? new Types.ObjectId(v.id) : byValues.get(key(v.values));
    if (!id || used.has(id.toString())) id = new Types.ObjectId();
    used.add(id.toString());
    return { _id: id, values: v.values, actualPrice: v.actualPrice, sku: v.sku ?? undefined, costPrice: v.costPrice ?? undefined, image: v.image && input.images.includes(v.image) ? v.image : undefined };
  });
  return { options: input.options ?? [], variants };
}

/** Whether these options and variants fit together, in words for the owner; null when they do. */
export function variantProblem(options: { name: string; values: string[] }[], variants: { values: string[]; sku?: string | null }[]): string | null {
  if (options.length === 0) return variants.length ? "Give the product an option, such as Size, before adding variants" : null;
  const names = options.map((o) => o.name.toLowerCase());
  if (new Set(names).size !== names.length) return "Two options have the same name";
  for (const o of options) {
    if (new Set(o.values.map((v) => v.toLowerCase())).size !== o.values.length) return `"${o.name}" has the same value twice`;
  }
  if (variants.length === 0) return "Keep at least one variant, or remove the options";
  if (variants.length > MAX_VARIANTS) return `A product can have at most ${MAX_VARIANTS} variants`;
  const seen = new Set<string>();
  const skus = new Set<string>();
  for (const v of variants) {
    if (v.values.length !== options.length || v.values.some((x, i) => !options[i].values.includes(x))) return `"${v.values.join(", ")}" does not match the product's options`;
    if (seen.has(key(v.values))) return `"${v.values.join(", ")}" is there twice`;
    seen.add(key(v.values));
    if (v.sku && skus.has(v.sku)) return `The SKU ${v.sku} is used twice`;
    if (v.sku) skus.add(v.sku);
  }
  return null;
}

/** A SKU names one thing in the store, whether it is a product's own or a variant's. */
export async function assertSkusFree(storeId: string, skus: (string | null | undefined)[], exceptId?: string): Promise<void> {
  const wanted = skus.filter((s): s is string => !!s);
  if (wanted.length === 0) return;
  const taken = await Product.findOne({ storeId, ...(exceptId ? { _id: { $ne: exceptId } } : {}), $or: [{ sku: { $in: wanted } }, { "variants.sku": { $in: wanted } }] })
    .select("title sku variants.sku")
    .lean<{ title: string; sku?: string; variants?: { sku?: string }[] }>();
  if (!taken) return;
  const sku = wanted.find((s) => taken.sku === s || taken.variants?.some((v) => v.sku === s));
  throw Errors.validation(`The SKU ${sku} is already used by ${taken.title}`);
}
