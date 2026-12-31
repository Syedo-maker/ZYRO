import { prismaUnscoped } from "../../lib/prisma";
import { refreshToken } from "../../lib/refreshToken";
import { Errors } from "../../errors/AppError";

/** What a new token keeps about the device: a rotated one carries its log-in on. */
export interface Device {
  sessionId?: string;
  startedAt?: Date;
  userAgent?: string;
}

/**
 * The devices an account is logged in on. A device is one log-in: its tokens change every 15 minutes,
 * its session id does not. Logging a device out deletes its tokens, so it is out when its access token
 * runs out, at most 15 minutes later (JWT_ACCESS_EXPIRES_IN).
 */
export const sessionService = {
  async list(userId: string, currentToken: string | undefined) {
    const tokens = await prismaUnscoped.refreshToken.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } });
    const mine = currentToken ? tokens.find((t) => t.tokenHash === refreshToken.hash(currentToken))?.sessionId : undefined;
    const devices = [...new Map([...tokens].reverse().map((t) => [t.sessionId, t])).values()];
    return devices
      .map((t) => ({ id: t.sessionId, current: t.sessionId === mine, userAgent: t.userAgent, startedAt: t.startedAt, lastUsedAt: t.createdAt }))
      .sort((a, b) => Number(b.current) - Number(a.current) || b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  },

  async logOut(userId: string, sessionId: string): Promise<void> {
    if ((await sessionService.end(userId, sessionId)) === 0) throw Errors.notFound("Device");
  },

  /** Every device but the one asking. */
  async logOutOthers(userId: string, currentToken: string | undefined): Promise<void> {
    const mine = currentToken ? await prismaUnscoped.refreshToken.findFirst({ where: { userId, tokenHash: refreshToken.hash(currentToken) }, select: { sessionId: true } }) : null;
    await prismaUnscoped.refreshToken.deleteMany({ where: { userId, ...(mine ? { sessionId: { not: mine.sessionId } } : {}) } });
  },

  async end(userId: string, sessionId: string): Promise<number> {
    return (await prismaUnscoped.refreshToken.deleteMany({ where: { userId, sessionId } })).count;
  },

  /** Every refresh leaves a token behind, so this is where the old ones go. */
  async forgetExpired(userId: string): Promise<void> {
    await prismaUnscoped.refreshToken.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  },
};
