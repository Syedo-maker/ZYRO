import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { productController } from "./product.controller";
import { recommendationController } from "../recommendations/recommendation.controller";
import { productReviewsRouter } from "../reviews/review.routes";
import { aiContentRouter } from "../ai-content/ai-content.routes";

// Mounted at /stores/:storeId/products; see app.ts.
export const productRouter = Router({ mergeParams: true });

// Public browsing/search: no auth (openapi.yaml: security: []). Tenant context is still
// needed because stock comes from the tenant-scoped inventory tables in Postgres.
productRouter.get("/", withTenantContext, productController.list);
// "suggest" is registered before "/:productId" so it is never read as a product id.
productRouter.get("/suggest", withTenantContext, productController.suggest);
productRouter.get("/categories", withTenantContext, productController.categories);
productRouter.get("/:productId", withTenantContext, productController.get);
// "Products like this one" (Phase 6). Public, like the catalog it draws from.
productRouter.get("/:productId/recommendations", withTenantContext, recommendationController.forProduct);
// Reviews of a product: public to read, signed-in shoppers write their own.
productRouter.use("/:productId/reviews", productReviewsRouter);
// AI content tools (Phase 4, Module 6): description draft/regenerate/publish, auto-tag, SEO
// metadata. Each route below is individually permission-checked, same as product writes.
productRouter.use("/:productId", aiContentRouter);

// withTenantContext runs before requirePermission because that middleware itself reads
// the active tenant context (to look up the caller's StaffMember row) and because product
// writes also touch the tenant-scoped inventory tables.
productRouter.post("/", requireAuth, withTenantContext, requirePermission("PRODUCTS_WRITE"), productController.create);
productRouter.put(
  "/:productId",
  requireAuth,
  withTenantContext,
  requirePermission("PRODUCTS_WRITE"),
  productController.update
);
// The quick stock control on the products list (the product-listing change): the
// on-hand count only, recorded as a stock adjustment like a full edit that changes it.
productRouter.patch(
  "/:productId/stock",
  requireAuth,
  withTenantContext,
  requirePermission("INVENTORY_WRITE", "PRODUCTS_WRITE"),
  productController.setStock
);
productRouter.delete(
  "/:productId",
  requireAuth,
  withTenantContext,
  requirePermission("PRODUCTS_WRITE"),
  productController.remove
);
