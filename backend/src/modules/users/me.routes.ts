import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { answer } from "../../lib/http";
import { addressService } from "./address.service";
import { meController } from "./me.controller";

// Mounted at /users/me; see app.ts.
export const meRouter = Router();

meRouter.get("/", requireAuth, meController.getProfile);
meRouter.get("/stores", requireAuth, meController.listStores);
// Kept at checkout when the shopper asks for it.
meRouter.get("/addresses", requireAuth, answer((req) => addressService.list(req.userId!)));
meRouter.delete("/addresses/:addressId", requireAuth, answer((req) => addressService.remove(req.userId!, req.params.addressId), 204));
meRouter.patch("/preference", requireAuth, meController.setPreference);
