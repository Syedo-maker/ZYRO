import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { z } from "zod";
import { answer, parse, sendJsonFile } from "../../lib/http";
import { accountPasswordLimiter, dataExportLimiter } from "../../middleware/rateLimit.middleware";
import { jsonOf } from "../privacy/dataLifecycle.service";
import { accountDataService } from "./accountData.service";
import { meService } from "./me.service";
import { addressService } from "./address.service";
import { twoFactorRouter } from "./twoFactor.routes";
import { meController } from "./me.controller";

// Mounted at /users/me; see app.ts.
export const meRouter = Router();

meRouter.get("/", requireAuth, meController.getProfile);
const nameSchema = z.object({ name: z.string().trim().max(120).transform((n) => n || null) }).strict();
meRouter.patch("/", requireAuth, answer((req) => meService.setName(req.userId!, parse(nameSchema, req.body).name)));
meRouter.get("/stores", requireAuth, meController.listStores);
// Kept at checkout when the shopper asks for it.
meRouter.get("/addresses", requireAuth, answer((req) => addressService.list(req.userId!)));
meRouter.delete("/addresses/:addressId", requireAuth, answer((req) => addressService.remove(req.userId!, req.params.addressId), 204));
meRouter.get("/data", requireAuth, dataExportLimiter, answer(async (req, res) => sendJsonFile(res, "my-zyro-data", jsonOf(await accountDataService.read(req.userId!)))));
const passwordSchema = z.object({ password: z.string().min(1).max(200) }).strict();
meRouter.delete("/", requireAuth, accountPasswordLimiter, answer((req) => accountDataService.remove(req.userId!, parse(passwordSchema, req.body).password), 204));
meRouter.use("/two-factor", requireAuth, twoFactorRouter);
meRouter.patch("/preference", requireAuth, meController.setPreference);
