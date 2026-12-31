import { Prisma } from "@prisma/client";
import { Types } from "mongoose";
import { prisma } from "../../lib/prisma";
import { tenantContext } from "../../lib/tenantContext";
import { Category } from "../../models/Category.model";
import { Collection } from "../../models/Collection.model";
import type { MenuInput } from "./site.routes";

export type MenuItem = MenuInput["items"][number];
interface Link extends MenuItem {
  title: string;
  /** After the shop's own address: "/collections/65f...". */
  path: string;
}

const ids = (items: MenuItem[], type: MenuItem["type"]) => items.filter((i) => i.type === type).map((i) => i.id);
const mongoIds = (list: string[]) => list.filter((id) => Types.ObjectId.isValid(id));

/** What the chosen items are called today. One that was deleted, or is hidden, is left out. */
async function resolve(tenantId: string, items: MenuItem[]): Promise<Link[]> {
  if (items.length === 0) return [];
  const [categories, collections, pages] = await Promise.all([
    ids(items, "category").length ? Category.find({ storeId: tenantId, _id: { $in: mongoIds(ids(items, "category")) } }).select("name").lean<{ _id: Types.ObjectId; name: string }[]>() : [],
    ids(items, "collection").length ? Collection.find({ storeId: tenantId, visible: true, _id: { $in: mongoIds(ids(items, "collection")) } }).select("title").lean<{ _id: Types.ObjectId; title: string }[]>() : [],
    ids(items, "page").length ? tenantContext.run(tenantId, async () => await prisma.storePage.findMany({ where: { tenantId, visible: true, id: { in: ids(items, "page") } }, select: { id: true, title: true, slug: true } })) : [],
  ]);
  const found = new Map<string, { title: string; path: string }>();
  for (const c of categories) found.set(`category:${c._id}`, { title: c.name, path: `/products?category=${encodeURIComponent(c.name)}` });
  for (const c of collections) found.set(`collection:${c._id}`, { title: c.title, path: `/collections/${c._id}` });
  for (const p of pages) found.set(`page:${p.id}`, { title: p.title, path: `/pages/${p.slug}` });
  return items.flatMap((i) => {
    const link = found.get(`${i.type}:${i.id}`);
    return link ? [{ ...i, ...link }] : [];
  });
}

/** The shop's menu: up to 12 links to its categories, collections and pages. With none, it shows its categories. */
export const menuService = {
  /** For the storefront; null means the shop has not chosen one. `menu` is Tenant.menu. */
  async shown(tenantId: string, menu: Prisma.JsonValue) {
    if (!Array.isArray(menu) || menu.length === 0) return null;
    const links = await resolve(tenantId, menu as unknown as MenuItem[]);
    return links.length ? links.map(({ title, path }) => ({ title, path })) : null;
  },

  async get(tenantId: string) {
    const { menu } = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { menu: true } });
    return { items: await resolve(tenantId, Array.isArray(menu) ? (menu as unknown as MenuItem[]) : []) };
  },

  /** Only what exists and is shown is kept. */
  async set(tenantId: string, input: MenuInput) {
    const unique = [...new Map(input.items.map((i) => [`${i.type}:${i.id}`, i])).values()];
    const items = (await resolve(tenantId, unique)).map(({ type, id }) => ({ type, id }));
    await prisma.tenant.update({ where: { id: tenantId }, data: { menu: items.length ? items : Prisma.DbNull } });
    return this.get(tenantId);
  },
};
