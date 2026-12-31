import { z } from "zod";
import { DISCOUNT_TYPES, priceProblem, type Discount } from "../../lib/prices";
import { MAX_OPTIONS, MAX_VARIANTS, PRODUCT_STATUSES } from "../../models/Product.model";
import { variantProblem } from "./product.variants";

const sku = z.string().trim().min(1).max(100, "The SKU can be at most 100 characters").nullish();
const count = z.number().int("Stock is a whole number").min(0, "Stock cannot be below zero").max(1_000_000);
const optionText = z.string().trim().min(1, "An option needs a name and values").max(40, "Option names and values can be at most 40 characters");

// Mirrors ProductInput in backend/openapi.yaml.
export const productInputSchema = z.object({
  title: z.string().min(1, "Give the product a title").max(200, "The title can be at most 200 characters"),
  description: z.string().max(5000, "The description can be at most 5000 characters").optional().default(""),
  /**
   * Prices (the product-listing change). The owner sets the actual price (the MRP) and,
   * optionally, a discount: an amount off or a percentage off. The selling price the customer pays is
   * computed from them (lib/prices.ts), never sent.
   */
  actualPrice: z.number().positive("The price must be more than zero").max(10_000_000).optional(),
  /** "amount" (money off) or "percent"; null or absent with the value: no discount. */
  discountType: z.enum(DISCOUNT_TYPES).nullable().optional(),
  /** The amount or the percentage; 0 means no discount. */
  discountValue: z.number().min(0, "The discount cannot be below zero").max(10_000_000).nullable().optional(),
  /** Before the discount modes: the discounted price itself, read as an amount off. Kept for older callers. */
  discountPrice: z.number().positive("A discounted price must be more than zero").max(10_000_000).nullable().optional(),
  /** The single price of the API before the three; read as the actual price. Kept for older callers. */
  price: z.number().positive("The price must be more than zero").max(10_000_000).optional(),
  /** Target on-hand quantity at the store's default location; stored in inventory, not on the product. Left out: unchanged (0 for a new product). */
  stock: count.optional(),
  sku,
  /** Left out: unchanged (active for a new product). Only an active product is shown to shoppers and the register. */
  status: z.enum(PRODUCT_STATUSES).optional(),
  /**
   * What the shopper chooses between, such as Size and Colour, and each combination sold, with its own
   * price, SKU and stock. The product's own price, SKU and stock are then not used. Left out: unchanged,
   * so a caller that knows nothing of options cannot remove them; two empty lists remove them.
   */
  options: z.array(z.object({ name: optionText, values: z.array(optionText).min(1).max(MAX_VARIANTS) })).max(MAX_OPTIONS, `A product can have at most ${MAX_OPTIONS} options`).optional(),
  variants: z
    .array(
      z.object({
        /** An existing variant, which keeps its stock and history. */
        id: z.string().regex(/^[a-f0-9]{24}$/).optional(),
        values: z.array(optionText).min(1).max(MAX_OPTIONS),
        actualPrice: z.number().positive("The price must be more than zero").max(10_000_000),
        sku,
        costPrice: z.number().min(0).nullish(),
        image: z.string().max(2000).optional(),
        stock: count.optional(),
      })
    )
    .max(MAX_VARIANTS, `A product can have at most ${MAX_VARIANTS} variants`)
    .optional(),
  taxable: z.boolean().optional().default(true),
  /** Null removes it, as with the SKU; left out, both stay as they are. */
  costPrice: z.number().min(0).nullish(),
  /** The store's category (the product form always sends this). */
  categoryId: z.string().trim().min(1, "Choose a category").optional(),
  /**
   * A category by name, for API callers written before categories existed (voice notes among them).
   * It is matched to the store's category with the same normalized name, which is created if the
   * store has none; the product still ends up referencing that category by id.
   */
  category: z.string().trim().min(1).max(60).optional(),
  images: z.array(z.string().url("An image address is not a full web address")).max(10, "Use at most 10 images").optional().default([]),
  /** Often filled from an AI auto-tag suggestion (Phase 4, Module 6), but only once the
   *  merchant saves the form; the suggestion endpoint itself never writes to the product. */
  tags: z.array(z.string().trim().min(1, "A tag cannot be empty").max(30, "Each tag can be at most 30 characters")).max(10, "Use at most 10 tags").optional().default([]),
  seoTitle: z.string().trim().max(70, "The meta title can be at most 70 characters").optional(),
  seoDescription: z.string().trim().max(160, "The meta description can be at most 160 characters").optional(),
}).refine((v) => mrpOf(v) !== undefined, {
  message: "The price is required",
  path: ["actualPrice"],
}).refine((v) => v.discountPrice === undefined || v.discountPrice === null || v.discountPrice <= (mrpOf(v) ?? 0), {
  message: "The discounted price cannot be more than the actual price",
  path: ["discountPrice"],
}).refine((v) => (v.discountType ?? null) === null || (v.discountValue ?? null) !== null, {
  message: "Give the discount as well as whether it is an amount or a percentage",
  path: ["discountValue"],
}).refine((v) => (v.discountValue ?? 0) === 0 || (v.discountType ?? null) !== null, {
  message: "Say whether the discount is an amount or a percentage",
  path: ["discountType"],
}).refine((v) => (v.discountType ?? null) === null || v.discountPrice === undefined || v.discountPrice === null, {
  message: "Send the discount either as a type and value or as a discounted price, not both",
  path: ["discountPrice"],
}).superRefine((v, ctx) => {
  const mismatch = variantProblem(v.options ?? [], v.variants ?? []);
  if (mismatch) ctx.addIssue({ code: "custom", message: mismatch, path: ["variants"] });
  const problem = priceProblem(mrpOf(v) ?? 0, discountFromInput(v));
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: [problem.includes("MRP) must") ? "actualPrice" : "discountValue"] });
}).refine((v) => v.categoryId !== undefined || v.category !== undefined, {
  message: "Choose a category",
  path: ["categoryId"],
});
export type ProductInput = z.infer<typeof productInputSchema>;

/** The price (MRP) the discount is held against: the cheapest variant's, or the product's own. */
export function mrpOf(v: { variants?: { actualPrice: number }[]; actualPrice?: number; price?: number }): number | undefined {
  return v.variants?.length ? Math.min(...v.variants.map((x) => x.actualPrice)) : (v.actualPrice ?? v.price);
}

/**
 * One plain sentence for the shop owner from a refused product: the field rules above carry their own
 * messages, so the form can show them as they are instead of a vague "could not save".
 */
export function productProblem(error: z.ZodError): string {
  const lines = error.issues.map((i) => (i.code === "invalid_type" ? `${i.path.join(".") || "The product"}: ${i.message}` : i.message));
  return [...new Set(lines)].join("; ");
}

/**
 * The discount a request asks for: its type and value, or an older caller's discounted price read as
 * an amount off the MRP. Null for none (absent, or zero).
 */
export function discountFromInput(v: Pick<ProductInput, "variants" | "actualPrice" | "price" | "discountType" | "discountValue" | "discountPrice">): Discount | null {
  if (v.discountType && v.discountValue !== undefined && v.discountValue !== null) return v.discountValue > 0 ? { type: v.discountType, value: v.discountValue } : null;
  const mrp = mrpOf(v);
  if (v.discountPrice !== undefined && v.discountPrice !== null && mrp !== undefined) {
    const off = Math.round((mrp - v.discountPrice) * 100) / 100;
    return off > 0 ? { type: "amount", value: off } : null;
  }
  return null;
}

/** An empty box in a search form arrives as "": treat it as not given rather than as an error. */
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** The quick stock control on the products list: only the on-hand count. */
export const stockUpdateSchema = z.object({
  stock: count,
  /** Which option, for a product that has them. */
  variantId: z.string().min(1).max(64).optional(),
});
export type StockUpdateInput = z.infer<typeof stockUpdateSchema>;

export const PRODUCT_SORTS = ["relevance", "newest", "price_asc", "price_desc", "title"] as const;

export const listProductsQuerySchema = z
  .object({
    q: z.preprocess(blankToUndefined, z.string().trim().max(100).optional()),
    category: z.preprocess(blankToUndefined, z.string().trim().max(100).optional()),
    /** A collection's id: only what is in it. */
    collection: z.preprocess(blankToUndefined, z.string().trim().max(64).optional()),
    minPrice: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(10_000_000).optional()),
    maxPrice: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(10_000_000).optional()),
    /** Only products with stock on hand. */
    inStock: z.preprocess(blankToUndefined, z.enum(["true", "false"]).optional()).transform((v) => v === "true"),
    /**
     * Take the search words literally (Part F): no spelling correction, no Roman Urdu alternatives
     * and no search by meaning. Behind the "search for what I typed instead" link.
     */
    exact: z.preprocess(blankToUndefined, z.enum(["true", "false", "1", "0"]).optional()).transform((v) => v === "true" || v === "1"),
    /** `relevance` ranks search matches best first; without a search it means newest. */
    sort: z.preprocess(blankToUndefined, z.enum(PRODUCT_SORTS).optional()),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    offset: z.coerce.number().int().min(0).optional().default(0),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    message: "minPrice cannot be more than maxPrice",
  });
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

export const suggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(60),
});
