import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { twoFactorService } from "./twoFactor.service";
import { originOf } from "./securityAudit";

/**
 * Mounted at /platform/security, inside the platform router: platform admins only, checked on the
 * server from the database (requireAuth + requireSuperAdmin there). Two-step login for the signed-in
 * admin, and the security log.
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

const codeBody = z.object({ code: z.string().trim().max(12).regex(/^[\d ]+$/, "code: 6 digits") }).strict();
const parseCode = (body: unknown) => {
  const parsed = codeBody.safeParse(body);
  if (!parsed.success) throw Errors.validation(parsed.error.issues.map((i) => i.message).join("; "));
  return parsed.data.code;
};
const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).optional().default(50) }).strict();

platformSecurityRouter.get(
  "/two-factor",
  run(async (req, res) => {
    res.status(200).json(await twoFactorService.status(req.userId!));
  })
);

platformSecurityRouter.post(
  "/two-factor/setup",
  run(async (req, res) => {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: req.userId! }, select: { email: true } });
    // The secret is shown once, to its owner, for the app. Not cached anywhere.
    res.set("Cache-Control", "no-store").status(200).json(await twoFactorService.beginSetup(req.userId!, user.email));
  })
);

platformSecurityRouter.post(
  "/two-factor/enable",
  run(async (req, res) => {
    res.set("Cache-Control", "no-store").status(200).json(await twoFactorService.enable(req.userId!, parseCode(req.body), originOf(req)));
  })
);

platformSecurityRouter.post(
  "/two-factor/recovery-codes",
  run(async (req, res) => {
    res.set("Cache-Control", "no-store").status(200).json(await twoFactorService.renewRecoveryCodes(req.userId!, parseCode(req.body), originOf(req)));
  })
);

/** The newest entries first, with the admin's email. Never a password, code, token or secret: none is stored. */
platformSecurityRouter.get(
  "/events",
  run(async (req, res) => {
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) throw Errors.validation(parsed.error.issues.map((i) => i.message).join("; "));
    const events = await prismaUnscoped.securityAuditEvent.findMany({ orderBy: { createdAt: "desc" }, take: parsed.data.limit });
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
