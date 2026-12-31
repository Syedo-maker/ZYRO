import { prisma } from "../../lib/prisma";
import { tenantContext } from "../../lib/tenantContext";
import { Errors } from "../../errors/AppError";
import type { PageInput } from "./site.routes";

export const MAX_PAGES = 50;

const view = (p: { id: string; slug: string; title: string; body: string; visible: boolean; updatedAt: Date }) => ({ id: p.id, slug: p.slug, title: p.title, body: p.body, visible: p.visible, updatedAt: p.updatedAt });

/** "Size guide & fit" becomes "size-guide-fit". A title with no Latin letters gets "page". */
export function slugFor(title: string): string {
  const slug = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return slug || "page";
}

async function find(tenantId: string, id: string) {
  const page = await prisma.storePage.findFirst({ where: { id, tenantId } });
  if (!page) throw Errors.notFound("Page");
  return page;
}

/** The pages a shop writes itself. Run inside the shop's tenant context. */
export const pageService = {
  async list(tenantId: string) {
    return { data: (await prisma.storePage.findMany({ where: { tenantId }, orderBy: { title: "asc" } })).map(view) };
  },

  async get(tenantId: string, id: string) {
    return view(await find(tenantId, id));
  },

  async create(tenantId: string, input: PageInput) {
    const taken = new Set((await prisma.storePage.findMany({ where: { tenantId }, select: { slug: true } })).map((p) => p.slug));
    if (taken.size >= MAX_PAGES) throw Errors.conflict(`A shop can have at most ${MAX_PAGES} pages`);
    const base = slugFor(input.title);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    try {
      return view(await prisma.storePage.create({ data: { ...input, tenantId, slug } }));
    } catch (err) {
      // Two of the same name at the same moment.
      if ((err as { code?: string }).code === "P2002") throw Errors.conflict("That page was just added. Reload to see it.");
      throw err;
    }
  },

  /** The address stays as it was, so links already shared keep working. */
  async update(tenantId: string, id: string, input: PageInput) {
    await find(tenantId, id);
    await prisma.storePage.updateMany({ where: { id, tenantId }, data: input });
    return this.get(tenantId, id);
  },

  async remove(tenantId: string, id: string) {
    const { count } = await prisma.storePage.deleteMany({ where: { id, tenantId } });
    if (count === 0) throw Errors.notFound("Page");
  },

  /** For a shopper: a hidden page answers as if it did not exist. */
  async read(tenantId: string, slug: string) {
    const page = await tenantContext.run(tenantId, async () => await prisma.storePage.findFirst({ where: { tenantId, slug: slug.toLowerCase(), visible: true } }));
    if (!page) throw Errors.notFound("Page");
    return { slug: page.slug, title: page.title, body: page.body, updatedAt: page.updatedAt };
  },

  /** The titles for the shop's footer. */
  async links(tenantId: string) {
    return tenantContext.run(tenantId, async () => await prisma.storePage.findMany({ where: { tenantId, visible: true }, orderBy: { createdAt: "asc" }, select: { slug: true, title: true } }));
  },
};
