import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { todoService } from "./todo.service";

// Mounted at /stores/:storeId/to-do; see app.ts. The same permission as the page that shows it (Home).
export const todoRouter = Router({ mergeParams: true });

todoRouter.get("/", requireAuth, withTenantContext, requirePermission("ANALYTICS_READ"), async (req, res, next) => {
  try {
    res.status(200).json(await todoService.get(req.params.storeId));
  } catch (err) {
    next(err);
  }
});
