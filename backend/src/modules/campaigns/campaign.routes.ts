import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { campaignTestLimiter } from "../../middleware/rateLimit.middleware";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { campaignService } from "./campaign.service";

const inputSchema = z.object({
  /** One line: it is a mail header. */
  subject: z.string().trim().min(1).max(120).refine((v) => !/[\r\n]/.test(v), "Keep the subject on one line"),
  /** Plain text; an empty line starts a new paragraph. */
  body: z.string().trim().min(1).max(5000),
  audience: z.string().trim().max(60).regex(/^(all|repeat|away|tag:.+)$/).default("all"),
  discountCodeId: z.string().max(40).nullable().default(null),
});
export type CampaignInput = z.output<typeof inputSchema>;

/** Mounted at /stores/:storeId/campaigns: emails to customers who agreed to them. */
export const campaignRouter = Router({ mergeParams: true });
campaignRouter.use(requireAuth, withTenantContext, requirePermission("DISCOUNTS_WRITE"));

campaignRouter.get("/", answer(async (req) => campaignService.list(req.params.storeId)));
campaignRouter.get("/groups", answer(async (req) => campaignService.groups(req.params.storeId)));
campaignRouter.post("/preview", answer(async (req) => campaignService.preview(req.params.storeId, parse(inputSchema, req.body))));
campaignRouter.post("/", answer(async (req) => campaignService.create(req.params.storeId, req.userId!, parse(inputSchema, req.body)), 201));
campaignRouter.get("/:campaignId", answer(async (req) => campaignService.get(req.params.storeId, req.params.campaignId)));
campaignRouter.put("/:campaignId", answer(async (req) => campaignService.update(req.params.storeId, req.params.campaignId, parse(inputSchema, req.body))));
campaignRouter.delete("/:campaignId", answer(async (req) => campaignService.remove(req.params.storeId, req.params.campaignId), 204));
campaignRouter.post("/:campaignId/test", campaignTestLimiter, answer(async (req) => campaignService.test(req.params.storeId, req.userId!, req.params.campaignId)));
campaignRouter.post("/:campaignId/send", answer(async (req) => campaignService.send(req.params.storeId, req.params.campaignId)));
