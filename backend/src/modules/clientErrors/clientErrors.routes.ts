import { Router } from "express";
import { z } from "zod";
import { reportError } from "../../lib/errorTracking";
import { answer, parse } from "../../lib/http";
import { logger } from "../../lib/logger";
import { clientErrorLimiter } from "../../middleware/rateLimit.middleware";

/**
 * POST /client-errors: a page of the web app broke in someone's browser. Without this nobody would
 * know. It goes to the log and to error tracking (SENTRY_DSN), and nowhere else: nothing is stored.
 * The page is named by its pattern (/store/:storeId/cart), so no shop, order or person is in it.
 */
const schema = z
  .object({
    message: z.string().trim().min(1).max(300),
    stack: z.string().max(4000).optional(),
    page: z.string().max(120).regex(/^\/[^\s?#]*$/, "page: a path such as /store/:storeId"),
    appVersion: z.string().trim().min(1).max(40),
  })
  .strict();

/** An error's text can quote what was typed: addresses and long numbers are taken out. */
export const withoutPersonalData = (text: string) => text.replace(/[^\s@"'<>()]+@[^\s@"'<>()]*[a-z0-9]/gi, "[email]").replace(/\+?\d[\d -]{7,}\d/g, "[number]");

export const clientErrorsRouter = Router();
clientErrorsRouter.post(
  "/",
  clientErrorLimiter,
  answer(async (req) => {
    const input = parse(schema, req.body);
    const err = new Error(withoutPersonalData(input.message));
    err.name = "BrowserError";
    err.stack = `BrowserError: ${err.message}\n${withoutPersonalData(input.stack ?? "")}`;
    logger.warn({ err, page: input.page, appVersion: input.appVersion }, "a page broke in the browser");
    reportError(err, { where: "browser", path: input.page });
  })
);
