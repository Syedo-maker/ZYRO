import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { isDemoSlug } from "../../lib/demo";
import { Errors } from "../../errors/AppError";
import { registerSchema } from "../auth/auth.validation";

/** Earlier addresses go on opening the shop, so each one is a name nobody else can have. */
const MAX_OLD = 5;

export const addressSchema = z.object({ slug: registerSchema.shape.storeSlug }).strict();

export const addressService = {
  /** The shop at an address: by its id, its address, or one it had before. An id always wins, so no shop can take another's by its name. */
  async find(idOrSlug: string): Promise<string | null> {
    const slug = idOrSlug.toLowerCase();
    const shop =
      (await prismaUnscoped.tenant.findUnique({ where: { id: idOrSlug }, select: { id: true } })) ??
      (await prismaUnscoped.tenant.findUnique({ where: { slug }, select: { id: true } }));
    return shop?.id ?? (await prismaUnscoped.oldShopAddress.findUnique({ where: { slug } }))?.tenantId ?? null;
  },

  /** Whether an address is taken, also by a shop that had it before. `except` is the shop that wants it. */
  async taken(slug: string, except?: string): Promise<boolean> {
    const [now, before] = await Promise.all([
      prismaUnscoped.tenant.findUnique({ where: { slug }, select: { id: true } }),
      prismaUnscoped.oldShopAddress.findUnique({ where: { slug } }),
    ]);
    return (now !== null && now.id !== except) || (before !== null && before.tenantId !== except);
  },

  async change(storeId: string, slug: string): Promise<{ slug: string }> {
    const { slug: was } = await prismaUnscoped.tenant.findUniqueOrThrow({ where: { id: storeId }, select: { slug: true } });
    if (was === slug) return { slug };
    if (isDemoSlug(was)) throw Errors.conflict("A demo shop keeps its address.");
    if (await this.taken(slug, storeId)) throw Errors.slugTaken();
    if ((await prismaUnscoped.oldShopAddress.count({ where: { tenantId: storeId, slug: { not: slug } } })) >= MAX_OLD) {
      throw Errors.conflict(`You have changed your address ${MAX_OLD} times. Go back to one you had before, or write to us.`);
    }
    try {
      await prismaUnscoped.$transaction([
        prismaUnscoped.oldShopAddress.deleteMany({ where: { tenantId: storeId, slug } }),
        prismaUnscoped.oldShopAddress.create({ data: { slug: was, tenantId: storeId } }),
        prismaUnscoped.tenant.update({ where: { id: storeId }, data: { slug } }),
      ]);
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw Errors.slugTaken();
      throw err;
    }
    return { slug };
  },
};
