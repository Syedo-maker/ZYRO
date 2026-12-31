import { Router, type Request } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireSuperAdmin } from "../../middleware/requireSuperAdmin.middleware";
import { answer, parse } from "../../lib/http";
import { PLAN_ORDER } from "../../lib/plans";
import { originOf } from "../adminSecurity/securityAudit";
import { platformSecurityRouter } from "../adminSecurity/adminSecurity.routes";
import { platformScoutRouter } from "../scout/scout.routes";
import { platformTrendsRouter } from "../trends/trends.routes";
import { jobsService } from "./jobs.service";
import { platformService, SHOP_FILTERS } from "./platform.service";
import { shopSupportService } from "./shopSupport.service";

// Mounted at /platform (see app.ts). Super administrators only; no customer data.
export const platformRouter = Router();
platformRouter.use(requireAuth, requireSuperAdmin);

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  show: z.enum(SHOP_FILTERS).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  offset: z.coerce.number().int().min(0).optional().default(0),
});
const reason = z.string("Write a reason").trim().min(5, "Write a reason of at least 5 characters").max(300, "Keep the reason under 300 characters");
const planBody = z.object({ plan: z.enum(PLAN_ORDER as [(typeof PLAN_ORDER)[number]]), months: z.number().int().min(1, "Choose at least 1 month").max(24, "Choose at most 24 months").default(1), reason }).strict();

const admin = (req: Request) => ({ userId: req.userId!, origin: originOf(req) });

platformRouter.get("/summary", answer(() => platformService.summary()));
platformRouter.get("/tenants", answer((req) => platformService.tenants(parse(listQuery, req.query))));

// One shop, for support. Every look and every change is written down (shopSupport.service.ts).
platformRouter.get("/tenants/:id", answer((req) => shopSupportService.view(req.params.id, admin(req))));
platformRouter.put("/tenants/:id/plan", answer((req) => shopSupportService.givePlan(req.params.id, admin(req), parse(planBody, req.body))));
platformRouter.put("/tenants/:id/pause", answer((req) => shopSupportService.pause(req.params.id, admin(req), parse(z.object({ reason }).strict(), req.body).reason)));
platformRouter.delete("/tenants/:id/pause", answer((req) => shopSupportService.unpause(req.params.id, admin(req))));
platformRouter.delete("/tenants/:id/two-factor", answer((req) => shopSupportService.removeTwoStep(req.params.id, admin(req))));

platformRouter.get("/jobs", answer(() => jobsService.list()));
platformRouter.post("/jobs/:queue/retry", answer((req) => jobsService.retry(req.params.queue)));
platformRouter.delete("/jobs/:queue/failed", answer((req) => jobsService.clear(req.params.queue)));

// Part D: the Trend Scout's reports, Google Trends imports and "run now".
platformRouter.use("/trends", platformTrendsRouter);
platformRouter.use("/product-scout", platformScoutRouter);
// The security log (2026-12).
platformRouter.use("/security", platformSecurityRouter);
