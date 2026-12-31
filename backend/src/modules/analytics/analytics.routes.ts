import { Router, type Request } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { analyticsService, resolveRange } from "./analytics.service";
import { planService } from "../billing/plan.service";
import { exportSchema, summaryQuerySchema } from "./analytics.validation";
import { answer, parse, sendCsv } from "../../lib/http";
import { moneyService } from "./money.service";

// Mounted at /stores/:storeId/analytics; see app.ts. Owner, or staff with analytics_read.
export const analyticsRouter = Router({ mergeParams: true });

/** The window asked for, once the plan allows a report that long (Free 30 days, Pro 90, Business 365). */
async function windowOf(req: Request) {
  const query = parse(summaryQuerySchema, req.query);
  const { from, to } = resolveRange(query);
  await planService.assertAnalyticsRange(req.params.storeId, from, to);
  return { query, from, to, tz: query.tzOffsetMinutes };
}
const read = [requireAuth, withTenantContext, requirePermission("ANALYTICS_READ")];

analyticsRouter.get("/summary", read, answer(async (req) => analyticsService.summary(req.params.storeId, (await windowOf(req)).query)));
analyticsRouter.get("/money", read, answer(async (req) => {
  const { from, to } = await windowOf(req);
  return moneyService.summary(req.params.storeId, from, to);
}));
analyticsRouter.get("/export", read, answer(async (req, res) => {
  const what = parse(exportSchema, req.query.what);
  const { from, to, tz } = await windowOf(req);
  const id = req.params.storeId;
  sendCsv(res, what === "days" ? "sales" : what, what === "money" ? await moneyService.export(id, from, to, tz) : await analyticsService.export(id, what, from, to, tz));
}));
