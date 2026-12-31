import { Router } from "express";
import { z } from "zod";
import { answer, parse, sendCsv, sendJsonFile } from "../../lib/http";
import { requireOwner } from "../../middleware/requireOwner.middleware";
import { eraseShopCustomer, exportShopCustomer, jsonOf } from "../privacy/dataLifecycle.service";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { tagSchema } from "../orders/order.validation";
import { customerAdminService } from "./customer.admin.service";

const listSchema = z.object({
  /** Part of a name, email or phone number. */
  q: z.string().trim().min(1).max(100).optional(),
  tag: tagSchema.optional(),
  sort: z.enum(["last_order", "spent", "orders", "newest"]).default("last_order"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListCustomersQuery = z.output<typeof listSchema>;

const phone = z.string().trim().max(40).refine((v) => v.replace(/\D/g, "").length >= 8, "Enter a full phone number");
const email = z.string().trim().toLowerCase().email().max(254);
const details = {
  name: z.string().trim().min(1).max(120).nullable().optional(),
  email: email.nullable().optional(),
  phone: phone.nullable().optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  tags: z.array(tagSchema).max(20).optional(),
  /** The customer told the shop they want its emails about offers, or no longer do. */
  offers: z.boolean().optional(),
};
const createSchema = z.object(details).refine((v) => v.name || v.email || v.phone, "Enter a name, email or phone");
const updateSchema = z.object(details);
export type CustomerDetails = z.output<typeof updateSchema>;

/** Mounted at /stores/:storeId/customers. For staff who handle orders. */
export const customerRouter = Router({ mergeParams: true });
customerRouter.use(requireAuth, withTenantContext, requirePermission("ORDERS_WRITE"));

customerRouter.get("/", answer(async (req) => customerAdminService.list(req.params.storeId, parse(listSchema, req.query))));
customerRouter.get("/export", answer(async (req, res) => sendCsv(res, "customers", await customerAdminService.export(req.params.storeId, parse(listSchema, req.query)))));
customerRouter.get("/tags", answer(async (req) => ({ tags: await customerAdminService.tags(req.params.storeId) })));
customerRouter.post("/", answer(async (req) => customerAdminService.create(req.params.storeId, parse(createSchema, req.body)), 201));
// A customer who asks the shop for a copy of what it knows, or to be forgotten: the owner answers.
customerRouter.get("/:customerId/data", requireOwner, answer(async (req, res) => sendJsonFile(res, "customer-data", jsonOf(await exportShopCustomer(req.params.storeId, req.params.customerId)))));
customerRouter.delete("/:customerId", requireOwner, answer((req) => eraseShopCustomer(req.params.storeId, req.params.customerId)));
customerRouter.get("/:customerId", answer(async (req) => customerAdminService.get(req.params.storeId, req.params.customerId)));
customerRouter.patch("/:customerId", answer(async (req) => customerAdminService.update(req.params.storeId, req.params.customerId, parse(updateSchema, req.body))));
