import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { optionalAuth } from "../../middleware/optionalAuth.middleware";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireSuperAdmin } from "../../middleware/requireSuperAdmin.middleware";
import { feedbackIpLimiter, feedbackUserLimiter } from "../../middleware/rateLimit.middleware";
import { Errors } from "../../errors/AppError";
import { feedbackService } from "./feedback.service";
import { feedbackFiltersSchema, feedbackListSchema, sendFeedbackSchema, updateFeedbackSchema } from "./feedback.validation";

/**
 * Send feedback (2026-12).
 *   POST /feedback            anyone, signed in or not: strict limits per address and per account, a honeypot
 *   /platform/feedback        platform admins only (checked on the server, from the database): the inbox
 */

const parse = <T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): T => {
  const result = schema.safeParse(input);
  if (!result.success) throw Errors.validation(result.error.issues.map((i) => (i.message.includes(":") ? i.message : `${i.path.join(".") || "body"}: ${i.message}`)).join("; "));
  return result.data;
};

type Handler = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => Promise<void>;

const run =
  (fn: Handler): RequestHandler =>
  async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

export const feedbackRouter = Router();

feedbackRouter.post(
  "/",
  optionalAuth,
  feedbackIpLimiter,
  feedbackUserLimiter,
  run(async (req, res) => {
    const input = parse(sendFeedbackSchema, req.body);
    // A filled-in hidden field means a bot: it gets the same answer, and nothing is stored.
    if (!input.website) await feedbackService.send(input, req.userId);
    res.status(201).json({ received: true });
  })
);

export const feedbackAdminRouter = Router();
feedbackAdminRouter.use(requireAuth, requireSuperAdmin);

feedbackAdminRouter.get(
  "/",
  run(async (req, res) => {
    res.status(200).json(await feedbackService.list(parse(feedbackListSchema, req.query)));
  })
);

// Before /:id, so "export.csv" is not read as an id.
feedbackAdminRouter.get(
  "/export.csv",
  run(async (req, res) => {
    const csv = await feedbackService.exportCsv(parse(feedbackFiltersSchema, req.query));
    res
      .status(200)
      .set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="zyro-feedback-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      })
      .send(csv);
  })
);

feedbackAdminRouter.get(
  "/:id",
  run(async (req, res) => {
    res.status(200).json(await feedbackService.get(req.params.id));
  })
);

feedbackAdminRouter.patch(
  "/:id",
  run(async (req, res) => {
    res.status(200).json(await feedbackService.update(req.params.id, parse(updateFeedbackSchema, req.body)));
  })
);
