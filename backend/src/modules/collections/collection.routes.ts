import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireMember } from "../../middleware/requireMember.middleware";
import { requirePermission } from "../../middleware/requirePermission.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { COLLECTION_FIELDS, MAX_CHOSEN, MAX_RULES } from "../../models/Collection.model";
import { collectionService } from "./collection.service";

const id = z.string().regex(/^[a-f0-9]{24}$/i, "not an id");
const rule = z
  .object({ field: z.enum(COLLECTION_FIELDS), value: z.string().trim().max(100).nullish() })
  .superRefine((r, ctx) => {
    const wrong = (message: string) => ctx.addIssue({ code: "custom", message, path: ["value"] });
    if (r.field === "discounted") return;
    if (!r.value) return wrong("Fill in every rule");
    if (r.field === "category" && !id.safeParse(r.value).success) wrong("Choose a category");
    if (r.field.startsWith("price_") && !(Number(r.value) >= 0 && Number(r.value) <= 10_000_000)) wrong("Enter a price");
  });

const collectionSchema = z
  .object({
    title: z.string().trim().min(1, "Give the collection a name").max(80),
    description: z.string().trim().max(1000).default(""),
    image: z.string().url().max(2000).nullish(),
    kind: z.enum(["chosen", "rules"]),
    productIds: z.array(id).max(MAX_CHOSEN, `Pick at most ${MAX_CHOSEN} products, or use rules`).default([]),
    match: z.enum(["all", "any"]).default("all"),
    rules: z.array(rule).max(MAX_RULES).default([]),
    visible: z.boolean().default(true),
  })
  .refine((c) => c.kind === "chosen" || c.rules.length > 0, { message: "Add at least one rule", path: ["rules"] });
export type CollectionInput = z.output<typeof collectionSchema>;

/** Mounted at /stores/:storeId/collections: what shoppers browse. */
export const collectionRouter = Router({ mergeParams: true });
collectionRouter.get("/", withTenantContext, answer(async (req) => collectionService.listPublic(req.params.storeId)));

/** Mounted at /stores/:storeId/catalog/collections: the team's side. */
export const catalogCollectionsRouter = Router({ mergeParams: true });
catalogCollectionsRouter.use(requireAuth, withTenantContext, requireMember);
const write = requirePermission("PRODUCTS_WRITE");
catalogCollectionsRouter.get("/", answer(async (req) => collectionService.list(req.params.storeId)));
catalogCollectionsRouter.get("/:collectionId", answer(async (req) => collectionService.get(req.params.storeId, req.params.collectionId)));
catalogCollectionsRouter.post("/", write, answer(async (req) => collectionService.create(req.params.storeId, parse(collectionSchema, req.body)), 201));
catalogCollectionsRouter.put("/:collectionId", write, answer(async (req) => collectionService.update(req.params.storeId, req.params.collectionId, parse(collectionSchema, req.body))));
catalogCollectionsRouter.delete("/:collectionId", write, answer(async (req) => collectionService.remove(req.params.storeId, req.params.collectionId)));
