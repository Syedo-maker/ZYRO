import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { returnRequestService } from "./return.service";

const listSchema = z.object({
  status: z.enum(["requested", "approved", "declined", "closed"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
const decideSchema = z.object({ decision: z.enum(["approve", "decline"]), reply: z.string().trim().max(1000).optional() });

/** Mounted at /stores/:storeId/returns: what shoppers asked to send back. */
export const returnRouter = Router({ mergeParams: true });
returnRouter.use(requireAuth, withTenantContext, requirePermission("ORDERS_WRITE"));
returnRouter.get("/", answer(async (req) => returnRequestService.list(req.params.storeId, parse(listSchema, req.query))));
returnRouter.patch("/:returnId", answer(async (req) => returnRequestService.decide(req.params.storeId, req.params.returnId, req.userId!, parse(decideSchema, req.body))));
