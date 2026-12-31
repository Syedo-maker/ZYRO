import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireOwner } from "../../middleware/requireOwner.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { answer, parse } from "../../lib/http";
import { storeService } from "./store.service";
import { openSchema, taxSchema, updateContactSchema } from "./store.validation";
import { storeController } from "./store.controller";
import { policyController } from "./policy.controller";
import { pageService } from "../site/page.service";
import { setupService } from "./setup.service";

// Mounted at /stores/:storeId; see app.ts. Registered after the more specific
// /stores/:storeId/{staff,products,uploads} routers, but Express only matches routes this
// router actually defines ("/" and "/branding"), so mount order doesn't create a conflict.
export const storeRouter = Router({ mergeParams: true });

storeRouter.get("/", storeController.get); // public: no auth, per openapi.yaml
storeRouter.patch("/branding", requireAuth, requireOwner, storeController.updateBranding);
storeRouter.patch("/domain", requireAuth, requireOwner, storeController.updateDomain);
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
// The shop's own policy pages: anyone may read them; only the owner writes them.
storeRouter.get("/policies", policyController.list);
storeRouter.put("/policies/:kind", requireAuth, requireOwner, policyController.set);
// A page the shop wrote itself (modules/site).
storeRouter.get("/pages/:slug", answer((req) => pageService.read(req.params.storeId, req.params.slug)));
