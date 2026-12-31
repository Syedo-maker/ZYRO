import express, { Router } from "express";
import { z } from "zod";
import { Errors } from "../../errors/AppError";
import { answer, parse, sendCsv } from "../../lib/http";
import { hasStorePermission } from "../../lib/permissions";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireMember } from "../../middleware/requireMember.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { PRODUCT_STATUSES } from "../../models/Product.model";
import { catalogCollectionsRouter } from "../collections/collection.routes";
import { listProductsQuerySchema } from "../products/product.validation";
import { productService } from "../products/product.service";
import { bulkSchema, catalogBulk } from "./catalog.bulk";
import { catalogImport } from "./catalog.import";

const status = z.preprocess((v) => (v === "" ? undefined : v), z.enum(PRODUCT_STATUSES).optional());
const showsCost = (req: express.Request) => hasStorePermission(req.userId!, req.params.storeId, "PRODUCTS_WRITE");

/**
 * Mounted at /stores/:storeId/catalog: products as the shop's own team sees them, with drafts, archived
 * ones, costs and stock at every location. Shoppers use /products.
 */
export const catalogRouter = Router({ mergeParams: true });
catalogRouter.use("/collections", catalogCollectionsRouter);
catalogRouter.use(requireAuth, withTenantContext, requireMember);
catalogRouter.get(
  "/products",
  answer(async (req) => {
    const query = parse(listProductsQuerySchema, req.query);
    return productService.listForOwner(req.params.storeId, { ...query, status: parse(z.object({ status }), req.query).status }, await showsCost(req));
  })
);
catalogRouter.get("/products/:productId", answer(async (req) => productService.getForOwner(req.params.storeId, req.params.productId, await showsCost(req))));

const write = requirePermission("PRODUCTS_WRITE");
catalogRouter.post("/bulk", write, answer(async (req) => catalogBulk(req.params.storeId, parse(bulkSchema, req.body))));
catalogRouter.get("/export", write, answer(async (req, res) => sendCsv(res, "products", await catalogImport.export(req.params.storeId, parse(z.object({ status }), req.query).status))));

/** The file itself is the body: text/csv, up to 5 MB. */
const file = express.text({ type: ["text/csv", "text/plain"], limit: "5mb" });
const text = (req: express.Request) => {
  if (typeof req.body !== "string" || !req.body.trim()) throw Errors.validation("Send the CSV file as the body, with the type text/csv");
  return req.body;
};
catalogRouter.post("/import/preview", write, file, answer(async (req) => catalogImport.preview(req.params.storeId, text(req))));
catalogRouter.post("/import", write, file, answer(async (req) => catalogImport.run(req.params.storeId, req.userId!, text(req), parse(z.object({ offset: z.coerce.number().int().min(0).default(0) }), req.query).offset)));
