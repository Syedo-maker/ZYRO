import { prismaUnscoped } from "../../lib/prisma";
import { errorMessage, logger } from "../../lib/logger";

const KEPT_DAYS = 365;

/** Who changed what in a shop, for its owner. What is watched is in activity.watch.ts. */
export const activityService = {
  /** Never stops the change it is about: a line that cannot be written is only logged. */
  async add(tenantId: string, userId: string, what: string): Promise<void> {
    try {
      const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
      if (user) await prismaUnscoped.shopActivity.create({ data: { tenantId, userId, who: user.name ?? user.email, what: what.slice(0, 300) } });
    } catch (err) {
      logger.error({ err: errorMessage(err), tenantId }, "could not write a line of a shop's activity");
    }
  },

  /** What ZYRO's own people did in the shop. Their owner sees that it was ZYRO, not whose account it was. */
  async addFromZyro(tenantId: string, what: string): Promise<void> {
    await prismaUnscoped.shopActivity.create({ data: { tenantId, who: "ZYRO", what: what.slice(0, 300) } });
  },

  async list(tenantId: string, { limit, before }: { limit: number; before?: string }) {
    const rows = await prismaUnscoped.shopActivity.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      select: { id: true, who: true, what: true, createdAt: true },
    });
    return { data: rows.slice(0, limit), more: rows.length > limit };
  },

  async forgetOld(now = new Date()): Promise<number> {
    return (await prismaUnscoped.shopActivity.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEPT_DAYS * 86_400_000) } } })).count;
  },
};
