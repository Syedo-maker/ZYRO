import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { trackingService } from "./tracking.service";

const returnSchema = z.object({
  items: z.array(z.object({ orderItemId: z.string().min(1).max(60), quantity: z.number().int().min(1).max(100_000) })).min(1).max(200),
  reason: z.string().trim().min(3).max(1000),
});

/** Public. The token is 244 random bits, only ever given to the shopper and the shop. */
export const trackingRouter = Router();
trackingRouter.use((_req, res, next) => {
  // The address is the key: keep it out of caches, search engines and the next site's logs.
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  next();
});
trackingRouter.get("/:token", answer(async (req) => trackingService.get(req.params.token)));
trackingRouter.post("/:token/returns", answer(async (req) => trackingService.requestReturn(req.params.token, parse(returnSchema, req.body)), 201));
