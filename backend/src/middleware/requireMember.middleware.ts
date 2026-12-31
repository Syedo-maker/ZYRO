import type { RequestHandler } from "express";
import { prisma } from "../lib/prisma";
import { Errors } from "../errors/AppError";

/** Allows the store's owner and anyone on its team, whatever they may change. Mount after requireAuth + withTenantContext. */
export const requireMember: RequestHandler = async (req, _res, next) => {
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: req.params.storeId }, select: { ownerId: true } });
    if (!tenant) return next(Errors.notFound("Store"));
    if (tenant.ownerId === req.userId) return next();
    const staff = await prisma.staffMember.findFirst({ where: { tenantId: req.params.storeId, userId: req.userId }, select: { id: true } });
    next(staff ? undefined : Errors.forbidden("Only this store's team can see this"));
  } catch (err) {
    next(err);
  }
};
