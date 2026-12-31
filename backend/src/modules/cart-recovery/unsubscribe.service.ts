import crypto from "node:crypto";
import { env } from "../../config/env";
import { prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";

/**
 * Unsubscribing from a shop's marketing: its cart reminders and its emails about offers. One link stops
 * both, because "stop emailing me" means all of it. Emails about an order are not marketing and still come.
 *
 * Every such email carries a link, and a List-Unsubscribe header so the email app can show its own
 * one-click button (RFC 8058). The link names the shop and the person (their account on a reminder, the
 * shop's customer record on an offer), never the email address, and is signed so nobody can unsubscribe
 * someone else by guessing. It does not expire: an unsubscribe link must keep working. Changing
 * JWT_ACCESS_SECRET makes old links stop working, so the page then tells the shopper to reply instead.
 *
 * Opening the link only shows a page; the shopper presses a button to unsubscribe, so a mail
 * scanner that follows every link does not unsubscribe anyone by itself. The email app's one-click
 * button sends a POST, which unsubscribes at once.
 */

const ID = /^[a-z0-9]{10,40}$/;
/** Who a link is for. */
export type Reader = string | { customerId: string };
type Kind = "account" | "customer";
/** A key of its own per kind, derived from the server secret, so a signature is never valid as anything else. */
const KEY: Record<Kind, string> = { account: "zyro:unsubscribe:v1", customer: "zyro:unsubscribe:customer:v1" };

function signature(kind: Kind, storeId: string, id: string): string {
  const key = crypto.createHmac("sha256", env.jwt.accessSecret).update(KEY[kind]).digest();
  return crypto.createHmac("sha256", key).update(`${storeId}:${id}`).digest("base64url").slice(0, 32);
}

export function unsubscribeToken(storeId: string, reader: Reader): string {
  const [kind, id]: [Kind, string] = typeof reader === "string" ? ["account", reader] : ["customer", reader.customerId];
  return `${storeId}.${id}.${signature(kind, storeId, id)}`;
}

/** The page an email links to, and the address the email app's own unsubscribe button posts to. */
export function unsubscribeLinks(storeId: string, reader: Reader) {
  const t = unsubscribeToken(storeId, reader);
  const base = env.storefrontUrl.replace(/\/+$/, "");
  return { page: `${base}/unsubscribe?t=${t}`, oneClick: `${base}/api/v1/unsubscribe?t=${t}` };
}

const INVALID = "This unsubscribe link is not valid. To stop the emails, reply to one and ask the shop.";

function readToken(raw: unknown): { storeId: string; kind: Kind; id: string } {
  const parts = typeof raw === "string" ? raw.split(".") : [];
  if (parts.length !== 3 || !ID.test(parts[0]) || !ID.test(parts[1])) throw Errors.validation(INVALID);
  const [storeId, id, given] = parts;
  const actual = Buffer.from(given);
  for (const kind of ["account", "customer"] as const) {
    const expected = Buffer.from(signature(kind, storeId, id));
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) return { storeId, kind, id };
  }
  throw Errors.validation(INVALID);
}

/** The shop's name, and the person's account and customer record there; either may be missing or deleted since. */
async function open(token: unknown) {
  const { storeId, kind, id } = readToken(token);
  const [store, customer] = await Promise.all([
    prismaUnscoped.tenant.findUnique({ where: { id: storeId }, select: { name: true } }),
    prismaUnscoped.customer.findFirst({ where: { tenantId: storeId, ...(kind === "account" ? { userId: id } : { id }) }, select: { id: true, userId: true, offersAgreedAt: true, offersStoppedAt: true } }),
  ]);
  if (!store) throw Errors.notFound("Store");
  const wanted = kind === "account" ? id : customer?.userId;
  const user = wanted ? await prismaUnscoped.user.findUnique({ where: { id: wanted }, select: { id: true } }) : null;
  return { storeId, storeName: store.name, kind, customer, userId: user?.id };
}

export const unsubscribeService = {
  /** What the page shows: which shop, and whether this person is already unsubscribed from it. */
  async status(token: unknown) {
    const { storeId, storeName, kind, customer, userId } = await open(token);
    const unsubscribed = kind === "account" ? Boolean(userId && (await unsubscribeService.isOptedOut(storeId, userId))) : !customer?.offersAgreedAt || customer.offersStoppedAt !== null;
    return { storeName, unsubscribed };
  },

  async unsubscribe(token: unknown) {
    const { storeId, storeName, customer, userId } = await open(token);
    if (customer) await prismaUnscoped.customer.update({ where: { id: customer.id }, data: { offersStoppedAt: new Date() } });
    if (userId) await prismaUnscoped.emailOptOut.createMany({ data: [{ tenantId: storeId, userId }], skipDuplicates: true });
    return { storeName, unsubscribed: true };
  },

  /** "Changed your mind?": the same link turns the emails back on. Offers only for someone who had agreed to them. */
  async resubscribe(token: unknown) {
    const { storeId, storeName, customer, userId } = await open(token);
    if (customer) await prismaUnscoped.customer.update({ where: { id: customer.id }, data: { offersStoppedAt: null } });
    if (userId) await prismaUnscoped.emailOptOut.deleteMany({ where: { tenantId: storeId, userId } });
    return { storeName, unsubscribed: false };
  },

  async isOptedOut(storeId: string, userId: string) {
    return Boolean(await prismaUnscoped.emailOptOut.findFirst({ where: { tenantId: storeId, userId }, select: { userId: true } }));
  },
};
