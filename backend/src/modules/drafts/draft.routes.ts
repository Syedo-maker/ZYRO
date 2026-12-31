import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { tagSchema } from "../orders/order.validation";
import { draftService } from "./draft.service";

const text = (max: number) => z.string().trim().max(max).nullable().optional();
const amount = z.number().min(0).max(99_999_999).multipleOf(0.01);

const draftSchema = z.object({
  customerId: z.string().min(1).max(60).nullable().optional(),
  name: text(120),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(254)]).nullable().optional(),
  phone: text(40),
  address: z
    .object({ line1: text(200), line2: text(200), city: text(100), state: text(100), postalCode: text(32), country: z.string().trim().length(2).toUpperCase().nullable().optional() })
    .nullable()
    .optional(),
  items: z.array(z.object({ productId: z.string().min(1).max(60), variantId: z.string().min(1).max(60).nullish(), quantity: z.number().int().min(1).max(100_000) })).max(200),
  shippingAmount: amount.default(0),
  discountAmount: amount.default(0),
  discountReason: text(200),
  note: text(2000),
  tags: z.array(tagSchema).max(20).default([]),
});
export type DraftInput = z.output<typeof draftSchema>;

const placeSchema = z.object({
  /** How the customer pays: the courier collects, they transfer it, or the shop already has the money. */
  payment: z.enum(["cod", "bank_transfer", "paid_cash", "paid_other"]),
});
export type PlaceDraftInput = z.output<typeof placeSchema>;

const listSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).default(0) });

/** Mounted at /stores/:storeId/draft-orders: orders the shop writes for a customer. */
export const draftRouter = Router({ mergeParams: true });
draftRouter.use(requireAuth, withTenantContext, requirePermission("ORDERS_WRITE"));
draftRouter.get("/", answer(async (req) => draftService.list(req.params.storeId, parse(listSchema, req.query))));
draftRouter.post("/", answer(async (req) => draftService.create(req.params.storeId, req.userId!, parse(draftSchema, req.body)), 201));
draftRouter.get("/:draftId", answer(async (req) => draftService.get(req.params.storeId, req.params.draftId)));
draftRouter.put("/:draftId", answer(async (req) => draftService.update(req.params.storeId, req.params.draftId, parse(draftSchema, req.body))));
draftRouter.delete("/:draftId", answer(async (req) => draftService.remove(req.params.storeId, req.params.draftId)));
draftRouter.post("/:draftId/place", answer(async (req) => draftService.place(req.params.storeId, req.params.draftId, req.userId!, parse(placeSchema, req.body)), 201));
