import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { orderController } from "./order.controller";

// Mounted at /stores/:storeId/orders; see app.ts.
export const orderRouter = Router({ mergeParams: true });

orderRouter.use(requireAuth, withTenantContext);

orderRouter.get("/", requirePermission("ORDERS_WRITE"), orderController.list);
orderRouter.get("/export", requirePermission("ORDERS_WRITE"), orderController.export);
orderRouter.get("/tags", requirePermission("ORDERS_WRITE"), orderController.tags);
orderRouter.post("/bulk", requirePermission("ORDERS_WRITE"), orderController.bulk);
// The signed-in shopper's own orders. Declared before "/:orderId" so "mine" is never read as an order id.
orderRouter.get("/mine", orderController.listMine);
// No permission middleware here: the service lets the merchant side see any order and a
// shopper see only their own.
orderRouter.get("/:orderId", orderController.get);
orderRouter.patch("/:orderId/status", requirePermission("ORDERS_WRITE"), orderController.updateStatus);
orderRouter.post("/:orderId/refund", requirePermission("REFUNDS"), orderController.refund);
orderRouter.post("/:orderId/refund/preview", requirePermission("REFUNDS"), orderController.refundPreview);
orderRouter.post("/:orderId/refund/resume", requirePermission("REFUNDS"), orderController.resumeRefund);
orderRouter.post("/:orderId/shipments", requirePermission("ORDERS_WRITE"), orderController.createShipment);
orderRouter.patch("/:orderId/shipments/:shipmentId", requirePermission("ORDERS_WRITE"), orderController.updateShipment);
orderRouter.post("/:orderId/notes", requirePermission("ORDERS_WRITE"), orderController.addNote);
orderRouter.put("/:orderId/tags", requirePermission("ORDERS_WRITE"), orderController.setTags);
