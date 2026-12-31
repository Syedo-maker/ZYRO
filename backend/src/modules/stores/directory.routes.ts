import { addressService } from "./address.service";
import { domainService } from "./domain.service";
import { Router } from "express";
import { z } from "zod";
import { Errors } from "../../errors/AppError";
import { prismaUnscoped } from "../../lib/prisma";
import { registerSchema } from "../auth/auth.validation";
import { directoryService } from "./directory.service";
import { problemText } from "../../lib/problems";

/**
 * Mounted at /stores (see app.ts), before the /stores/:storeId router so "/" and "/categories" are
 * matched here rather than being read as a store id.
 *
 * Public on purpose: a shopper looking for somewhere to buy from has no account yet. Everything
 * returned is information a shop already shows on its own storefront.
 */
export const directoryRouter = Router();

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().positive().max(60).optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
});

directoryRouter.get("/", async (req, res, next) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));
  try {
    res.status(200).json(await directoryService.list(parsed.data));
  } catch (err) {
    next(err);
  }
});

/**
 * Whether a store address is free, for the sign-up form as the owner types. Checks the same rules as
 * registering does (format and reserved prefixes) and answers only yes or no: a store's address is
 * already public (its short link and the directory). Registering still checks again, so a race between
 * two owners is caught there.
 */
directoryRouter.get("/slug-availability", async (req, res, next) => {
  const slug = typeof req.query.slug === "string" ? req.query.slug : "";
  const format = registerSchema.shape.storeSlug.safeParse(slug);
  if (!format.success) return res.status(200).json({ slug, available: false, reason: "invalid" });
  try {
    const taken = await addressService.taken(slug);
    res.status(200).json({ slug, available: !taken, ...(taken ? { reason: "taken" } : {}) });
  } catch (err) {
    next(err);
  }
});

/** A store's short link (/s/:slug on the web app) leads here, then to the store's own page by id. */
directoryRouter.get("/by-slug/:slug", async (req, res, next) => {
  if (!/^[a-z0-9-]{3,50}$/.test(req.params.slug)) return next(Errors.notFound("Store"));
  try {
    const id = await addressService.find(req.params.slug);
    if (!id) return next(Errors.notFound("Store"));
    res.status(200).json({ id });
  } catch (err) {
    next(err);
  }
});

/** The shop at a domain of its own. The web app asks when it is opened on a name that is not ZYRO's. */
directoryRouter.get("/by-domain/:domain", async (req, res, next) => {
  try {
    const shop = await domainService.shopAt(req.params.domain);
    if (!shop) return next(Errors.notFound("Store"));
    res.status(200).json(shop);
  } catch (err) {
    next(err);
  }
});

directoryRouter.get("/categories", async (_req, res, next) => {
  try {
    res.status(200).json({ categories: await directoryService.categories() });
  } catch (err) {
    next(err);
  }
});
