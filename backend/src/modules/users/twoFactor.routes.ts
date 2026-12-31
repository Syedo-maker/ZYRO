import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { accountPasswordLimiter } from "../../middleware/rateLimit.middleware";
import { originOf } from "../adminSecurity/securityAudit";
import { twoFactorService } from "../adminSecurity/twoFactor.service";

/** Mounted at /users/me/two-factor, behind requireAuth: two-step login of the signed-in account. */
export const twoFactorRouter = Router();

const code = z.string().trim().max(12).regex(/^[\d ]+$/, "code: 6 digits");
const password = z.string().min(1).max(200);
const setupSchema = z.object({ password }).strict();
const codeSchema = z.object({ code }).strict();
const disableSchema = z
  .object({ password, code: code.optional(), recoveryCode: z.string().trim().max(40).optional() })
  .strict()
  .refine((b) => !!b.code !== !!b.recoveryCode, "Enter a code from your app, or a recovery code.");

// The secret and the recovery codes are shown once, to their owner: nothing on the way may keep them.
twoFactorRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
twoFactorRouter.get("/", answer((req) => twoFactorService.status(req.userId!)));
twoFactorRouter.post("/setup", accountPasswordLimiter, answer((req) => twoFactorService.beginSetup(req.userId!, parse(setupSchema, req.body).password)));
twoFactorRouter.post("/enable", answer((req) => twoFactorService.enable(req.userId!, parse(codeSchema, req.body).code, originOf(req))));
twoFactorRouter.post("/recovery-codes", answer((req) => twoFactorService.renewRecoveryCodes(req.userId!, parse(codeSchema, req.body).code, originOf(req))));
twoFactorRouter.post(
  "/disable",
  accountPasswordLimiter,
  answer((req) => {
    const { password, ...factor } = parse(disableSchema, req.body);
    return twoFactorService.disable(req.userId!, password, factor, originOf(req));
  }, 204)
);
