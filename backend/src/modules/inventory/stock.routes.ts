import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { locationService, stockService } from "./stock.service";

const id = z.string().min(1).max(64);
const units = z.number().int("Stock is a whole number").max(1_000_000);
const item = z.object({ productId: id, variantId: id.nullish() });
const blank = (v: unknown) => (v === "" ? undefined : v);
const page = { limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) };

const stockQuery = z.object({ q: z.preprocess(blank, z.string().trim().max(100).optional()), state: z.preprocess(blank, z.enum(["low", "out"]).optional()), location: z.preprocess(blank, id.optional()), ...page });
export type StockQuery = z.output<typeof stockQuery>;

const historyQuery = z.object({ productId: z.preprocess(blank, id.optional()), variantId: z.preprocess(blank, id.optional()), location: z.preprocess(blank, id.optional()), ...page });
export type HistoryQuery = z.output<typeof historyQuery>;

const adjustSchema = z.object({
  locationId: id.optional(),
  /** Each to an exact count, or up or down by some units. */
  items: z
    .array(
      item
        .extend({ set: units.min(0, "Stock cannot be below zero").optional(), by: units.min(-1_000_000).refine((n) => n !== 0, "Enter how many").optional() })
        .refine((i) => (i.set === undefined) !== (i.by === undefined), "Give either the new count or the change")
    )
    .min(1)
    .max(100),
  reason: z.enum(["count", "received", "damaged", "lost", "given_away", "other"]),
  note: z.string().trim().max(200).optional(),
});
export type AdjustInput = z.output<typeof adjustSchema>;

const transferSchema = z.object({ fromLocationId: id, toLocationId: id, items: z.array(item.extend({ quantity: units.min(1) })).min(1).max(100) });
export type TransferInput = z.output<typeof transferSchema>;

const lowSchema = item.extend({ locationId: id.optional(), lowAt: units.min(0).nullable() });
const locationName = z.string().trim().min(1, "Give the location a name").max(60);

/** Whoever may edit products may already set their stock, so either permission opens the stock page. */
const mayStock = requirePermission("INVENTORY_WRITE", "PRODUCTS_WRITE");

/** Mounted at /stores/:storeId/stock. */
export const stockRouter = Router({ mergeParams: true });
stockRouter.use(requireAuth, withTenantContext, mayStock);
stockRouter.get("/", answer(async (req) => stockService.list(req.params.storeId, parse(stockQuery, req.query))));
stockRouter.get("/history", answer(async (req) => stockService.history(req.params.storeId, parse(historyQuery, req.query))));
stockRouter.post("/adjust", answer(async (req) => stockService.adjust(req.params.storeId, req.userId!, parse(adjustSchema, req.body))));
stockRouter.post("/transfer", answer(async (req) => stockService.transfer(req.params.storeId, req.userId!, parse(transferSchema, req.body))));
stockRouter.put("/low-at", answer(async (req) => stockService.setLowAt(req.params.storeId, parse(lowSchema, req.body))));

/** Mounted at /stores/:storeId/locations. */
export const locationRouter = Router({ mergeParams: true });
locationRouter.use(requireAuth, withTenantContext, mayStock);
locationRouter.get("/", answer(async (req) => locationService.list(req.params.storeId)));
locationRouter.post("/", answer(async (req) => locationService.create(req.params.storeId, parse(z.object({ name: locationName }), req.body).name), 201));
locationRouter.patch(
  "/:locationId",
  answer(async (req) => locationService.update(req.params.storeId, req.params.locationId, parse(z.object({ name: locationName.optional(), isDefault: z.literal(true).optional() }), req.body)))
);
locationRouter.delete("/:locationId", answer(async (req) => locationService.remove(req.params.storeId, req.params.locationId)));
