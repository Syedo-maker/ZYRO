import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { requireOwner } from "../../middleware/requireOwner.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { menuService } from "./menu.service";
import { pageService } from "./page.service";

const pageSchema = z.object({
  title: z.string().trim().min(1, "Give the page a title").max(80),
  body: z.string().transform((v) => v.replace(/\r\n/g, "\n").trim()).pipe(z.string().min(1, "Write something on the page").max(20_000)),
  visible: z.boolean().default(true),
});
export type PageInput = z.output<typeof pageSchema>;

const menuSchema = z.object({
  items: z.array(z.object({ type: z.enum(["category", "collection", "page"]), id: z.string().min(1).max(40) })).max(12, "A menu can have at most 12 links"),
});
export type MenuInput = z.output<typeof menuSchema>;

/** Mounted at /stores/:storeId/site: the pages the owner writes and the menu they choose. Shoppers read a page at /stores/:storeId/pages/:slug. */
export const siteRouter = Router({ mergeParams: true });
siteRouter.use(requireAuth, requireOwner, withTenantContext);

siteRouter.get("/pages", answer((req) => pageService.list(req.params.storeId)));
siteRouter.post("/pages", answer(async (req) => pageService.create(req.params.storeId, parse(pageSchema, req.body)), 201));
siteRouter.get("/pages/:pageId", answer((req) => pageService.get(req.params.storeId, req.params.pageId)));
siteRouter.put("/pages/:pageId", answer(async (req) => pageService.update(req.params.storeId, req.params.pageId, parse(pageSchema, req.body))));
siteRouter.delete("/pages/:pageId", answer((req) => pageService.remove(req.params.storeId, req.params.pageId)));
siteRouter.get("/menu", answer((req) => menuService.get(req.params.storeId)));
siteRouter.put("/menu", answer(async (req) => menuService.set(req.params.storeId, parse(menuSchema, req.body))));
