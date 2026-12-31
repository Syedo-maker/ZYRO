import { z } from "zod";
import { AppError, Errors } from "../../errors/AppError";
import { computePrices, DISCOUNT_TYPES, priceProblem, type Discount } from "../../lib/prices";
import { priceOf, Product, PRODUCT_STATUSES, statusOf } from "../../models/Product.model";
import { planService } from "../billing/plan.service";
import { categoryService } from "../categories/category.service";
import { productService } from "../products/product.service";
import { forgetVocabulary } from "../search/search.service";

const ids = z.array(z.string().regex(/^[a-f0-9]{24}$/i, "not a product id")).min(1).max(100, "Choose at most 100 products at a time");
const tags = z.array(z.string().trim().min(1).max(30)).min(1).max(10);

export const bulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), ids, status: z.enum(PRODUCT_STATUSES) }),
  z.object({ action: z.literal("category"), ids, categoryId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("add_tags"), ids, tags }),
  z.object({ action: z.literal("remove_tags"), ids, tags }),
  /** A value of 0 takes the discount off. */
  z.object({ action: z.literal("discount"), ids, type: z.enum(DISCOUNT_TYPES), value: z.number().min(0).max(10_000_000) }),
  z.object({ action: z.literal("delete"), ids }),
]);
type BulkInput = z.output<typeof bulkSchema>;

/** One change to several products. What cannot be changed is named with the reason; the rest is done. */
export async function catalogBulk(storeId: string, input: BulkInput) {
  const docs = await Product.find({ storeId, _id: { $in: input.ids } });
  const failed: { id: string; title: string; problem: string }[] = [];
  const all = { storeId, _id: { $in: docs.map((d) => d._id) } };
  let changed = docs.length;

  switch (input.action) {
    case "status": {
      const back = docs.filter((d) => statusOf(d) === "archived").length;
      if (input.status !== "archived" && back > 0) await planService.assertCanAddProduct(storeId, back);
      await Product.updateMany(all, { $set: { status: input.status } });
      break;
    }
    case "category": {
      const category = await categoryService.resolveForProduct(storeId, { categoryId: input.categoryId });
      await Product.updateMany(all, { $set: { categoryId: category.id, category: category.name } });
      break;
    }
    case "add_tags":
    case "remove_tags":
      for (const d of docs) {
        const given = new Set(input.tags.map((t) => t.toLowerCase()));
        const rest = d.tags.filter((t) => !given.has(t.toLowerCase()));
        const next = input.action === "add_tags" ? [...rest, ...input.tags] : rest;
        if (next.length > 10) {
          failed.push({ id: d._id.toString(), title: d.title, problem: "A product can have at most 10 tags" });
          continue;
        }
        await Product.updateOne({ _id: d._id, storeId }, { $set: { tags: next } });
      }
      break;
    case "discount": {
      const discount: Discount | null = input.value > 0 ? { type: input.type, value: input.value } : null;
      for (const d of docs) {
        const mrp = priceOf(d).actual;
        const problem = priceProblem(mrp, discount);
        if (problem) {
          failed.push({ id: d._id.toString(), title: d.title, problem });
          continue;
        }
        const p = computePrices(mrp, discount);
        await Product.updateOne(
          { _id: d._id, storeId },
          {
            $set: { actualPrice: p.actual, salePrice: p.sale, ...(p.discount ? { discountType: p.discount.type, discountValue: p.discount.value } : {}) },
            $unset: { price: 1, discountPrice: 1, ...(p.discount ? {} : { discountType: 1, discountValue: 1 }) },
          }
        );
      }
      break;
    }
    case "delete":
      for (const d of docs) {
        try {
          await productService.remove(storeId, d._id.toString());
        } catch (err) {
          if (!(err instanceof AppError)) throw err;
          failed.push({ id: d._id.toString(), title: d.title, problem: err.detail ?? err.message });
        }
      }
      break;
    default:
      throw Errors.validation("Unknown action");
  }
  changed -= failed.length;
  void forgetVocabulary(storeId);
  return { changed, failed };
}
