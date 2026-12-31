import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { problemText } from "../../lib/problems";

/**
 * Mounted at /platform/security, inside the platform router: platform admins only, checked on the
 * server from the database (requireAuth + requireSuperAdmin there). The security log.
 */
export const platformSecurityRouter = Router();

type Handler = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => Promise<void>;
const run =
  (fn: Handler): RequestHandler =>
  async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).optional().default(50) }).strict();

/** The newest entries first, with the admin's email. Never a password, code, token or secret: none is stored. */
platformSecurityRouter.get(
  "/events",
  run(async (req, res) => {
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) throw Errors.validation(problemText(parsed.error));
    const events = await prismaUnscoped.securityAuditEvent.findMany({ where: { action: { startsWith: "admin." } }, orderBy: { createdAt: "desc" }, take: parsed.data.limit });
    const ids = [...new Set(events.map((e) => e.userId).filter((id): id is string => !!id))];
    const users = await prismaUnscoped.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true } });
    const emailOf = new Map(users.map((u) => [u.id, u.email]));
    res.status(200).json({
      data: events.map((e) => ({
        id: e.id,
        action: e.action,
        email: e.userId ? (emailOf.get(e.userId) ?? null) : null,
        ipPrefix: e.ipPrefix,
        userAgent: e.userAgent,
        details: e.details ?? null,
        createdAt: e.createdAt,
      })),
    });
  })
);
