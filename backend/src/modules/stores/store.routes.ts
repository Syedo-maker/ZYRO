import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireOwner } from "../../middleware/requireOwner.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { answer, parse } from "../../lib/http";
import { storeService } from "./store.service";
import { addressSchema, addressService } from "./address.service";
import { domainService } from "./domain.service";
import { openSchema, taxSchema, updateContactSchema, updateDomainSchema } from "./store.validation";
import { storeController } from "./store.controller";
import { policyController } from "./policy.controller";
import { pageService } from "../site/page.service";
import { setupService } from "./setup.service";
import { z } from "zod";
import { activityService } from "../activity/activity.service";
import { jsonOf, storeData } from "../privacy/dataLifecycle.service";
import { accountPasswordLimiter, dataExportLimiter } from "../../middleware/rateLimit.middleware";
import { sendJsonFile } from "../../lib/http";
import { deletionService } from "./deletion.service";

// Mounted at /stores/:storeId; see app.ts. Registered after the more specific
// /stores/:storeId/{staff,products,uploads} routers, but Express only matches routes this
// router actually defines ("/" and "/branding"), so mount order doesn't create a conflict.
export const storeRouter = Router({ mergeParams: true });

storeRouter.get("/", storeController.get); // public: no auth, per openapi.yaml
storeRouter.patch("/branding", requireAuth, requireOwner, storeController.updateBranding);
// The shop's address at ZYRO, and its own domain.
storeRouter.put("/address", requireAuth, requireOwner, answer((req) => addressService.change(req.params.storeId, parse(addressSchema, req.body).slug)));
storeRouter.get("/domain", requireAuth, requireOwner, answer((req) => domainService.view(req.params.storeId)));
storeRouter.patch("/domain", requireAuth, requireOwner, answer((req) => domainService.set(req.params.storeId, parse(updateDomainSchema, req.body).customDomain)));
storeRouter.get("/directory-listing", requireAuth, requireOwner, storeController.getDirectoryListing);
storeRouter.get("/currency", requireAuth, requireOwner, storeController.getCurrency);
// "Include my shop's sales in shared platform trends": the owner's alone, like the shop's other settings.
storeRouter.get("/trend-sharing", requireAuth, requireOwner, storeController.getTrendSharing);
storeRouter.put("/trend-sharing", requireAuth, requireOwner, storeController.setTrendSharing);
storeRouter.patch("/currency", requireAuth, requireOwner, storeController.updateCurrency);
// How customers reach the shop; shown on order emails and the tracking page.
storeRouter.get("/contact", requireAuth, requireOwner, answer(async (req) => storeService.contact(req.params.storeId)));
storeRouter.put("/contact", requireAuth, requireOwner, answer(async (req) => storeService.updateContact(req.params.storeId, parse(updateContactSchema, req.body))));
// The tax on what it sells, online and at the register.
storeRouter.get("/tax", requireAuth, requireOwner, answer((req) => storeService.tax(req.params.storeId)));
storeRouter.put("/tax", requireAuth, requireOwner, answer((req) => storeService.setTax(req.params.storeId, parse(taxSchema, req.body))));
// What is left to do before the shop can open, and opening or closing it.
storeRouter.get("/setup", requireAuth, requireOwner, withTenantContext, answer((req) => setupService.get(req.params.storeId)));
storeRouter.put("/open", requireAuth, requireOwner, withTenantContext, answer((req) => setupService.setOpen(req.params.storeId, parse(openSchema, req.body).open)));
// Who changed what, everything the shop has as one file, and deleting it.
const pageSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.string().max(40).optional() });
storeRouter.get("/activity", requireAuth, requireOwner, answer((req) => activityService.list(req.params.storeId, parse(pageSchema, req.query))));
storeRouter.get("/data", requireAuth, requireOwner, dataExportLimiter, answer(async (req, res) => sendJsonFile(res, "shop-data", jsonOf(await storeData(req.params.storeId)))));
const passwordSchema = z.object({ password: z.string().min(1).max(200) }).strict();
storeRouter.post("/deletion", requireAuth, requireOwner, accountPasswordLimiter, answer((req) => deletionService.ask(req.params.storeId, req.userId!, parse(passwordSchema, req.body).password)));
storeRouter.delete("/deletion", requireAuth, requireOwner, answer((req) => deletionService.stop(req.params.storeId)));
// The shop's own policy pages: anyone may read them; only the owner writes them.
storeRouter.get("/policies", policyController.list);
storeRouter.put("/policies/:kind", requireAuth, requireOwner, policyController.set);
// A page the shop wrote itself (modules/site).
storeRouter.get("/pages/:slug", answer((req) => pageService.read(req.params.storeId, req.params.slug)));
