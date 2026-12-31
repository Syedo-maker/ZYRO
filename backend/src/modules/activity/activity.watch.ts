import type { Request, RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { prismaUnscoped } from "../../lib/prisma";
import { Collection } from "../../models/Collection.model";
import { Product } from "../../models/Product.model";
import { errorMessage, logger } from "../../lib/logger";
import { activityService } from "./activity.service";

type Body = Record<string, unknown>;
interface Change {
  /** What was sent. */
  sent: Body;
  /** What was answered. */
  got: Body;
  /** The last part of the address. */
  id: string;
  /** What `before` found. */
  was?: string;
}
interface Rule {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** The address after /stores/<id>. */
  path: RegExp;
  /** The sentence after the person's name; null for a change not worth a line. */
  what: (c: Change) => string | null;
  /** The name of something about to be deleted. */
  before?: (storeId: string, id: string) => Promise<string | undefined>;
}

const named = (value: unknown) => (typeof value === "string" && value ? ` ${value}` : "");
const productTitle = async (storeId: string, id: string) => (isValidObjectId(id) ? (await Product.findOne({ storeId, _id: id }).select("title").lean())?.title : undefined);
const count = (list: unknown, one: string) => (Array.isArray(list) ? `${list.length} ${one}${list.length === 1 ? "" : "s"}` : `${one}s`);

/** The changes an owner would ask "who did that?" about: money, access, products and what customers see. */
const RULES: Rule[] = [
  { method: "PATCH", path: /^\/branding$/, what: () => "changed the shop's details" },
  { method: "PUT", path: /^\/address$/, what: ({ got }) => `changed the shop's address to${named(got.slug)}` },
  { method: "PATCH", path: /^\/domain$/, what: ({ sent }) => (sent.customDomain ? `set the domain${named(sent.customDomain)}` : "removed the shop's domain") },
  { method: "PUT", path: /^\/contact$/, what: () => "changed the contact details" },
  { method: "PATCH", path: /^\/currency$/, what: ({ got }) => `changed the currency to${named(got.currency)}` },
  { method: "PUT", path: /^\/tax$/, what: ({ got }) => `set the tax to ${got.taxRate}%` },
  { method: "PUT", path: /^\/open$/, what: ({ got }) => (got.open ? "opened the shop" : "closed the shop") },
  { method: "PUT", path: /^\/policies\/[^/]+$/, what: ({ id }) => `changed the ${id} policy` },
  { method: "PATCH", path: /^\/payments\/settings$/, what: () => "changed the ways to pay" },
  { method: "POST", path: /^\/staff\/invites$/, what: ({ got }) => `invited${named(got.email)} as a${named(got.role)}` },
  { method: "PATCH", path: /^\/staff\/[^/]+$/, what: ({ got }) => `made${named(got.email)} a${named(got.role)}` },
  {
    method: "DELETE", path: /^\/staff\/[^/]+$/, what: ({ was }) => `removed${named(was) || " someone"} from the team`,
    before: async (tenantId, id) => (await prismaUnscoped.staffMember.findFirst({ where: { tenantId, id }, select: { user: { select: { email: true } } } }))?.user.email,
  },
  { method: "PUT", path: /^\/pos\/settings$/, what: ({ got }) => `set the cashier discount limit to ${got.maxCashierDiscountPercent}%` },
  { method: "POST", path: /^\/products$/, what: ({ got }) => `added the product${named(got.title)}` },
  { method: "PUT", path: /^\/products\/[^/]+$/, what: ({ got }) => `changed the product${named(got.title)}` },
  { method: "DELETE", path: /^\/products\/[^/]+$/, what: ({ was }) => `deleted the product${named(was)}`, before: productTitle },
  { method: "POST", path: /^\/catalog\/bulk$/, what: ({ sent }) => `${sent.action === "delete" ? "deleted" : "changed"} ${count(sent.ids, "product")}` },
  { method: "POST", path: /^\/catalog\/import$/, what: () => "imported products" },
  {
    method: "DELETE", path: /^\/catalog\/collections\/[^/]+$/, what: ({ was }) => `deleted the collection${named(was)}`,
    before: async (storeId, id) => (isValidObjectId(id) ? (await Collection.findOne({ storeId, _id: id }).select("title").lean())?.title : undefined),
  },
  { method: "POST", path: /^\/discount-codes$/, what: ({ got }) => `made the discount${named(got.code)}` },
  { method: "PATCH", path: /^\/discount-codes\/[^/]+$/, what: ({ got, sent }) => `${sent.active === false ? "ended" : "changed"} the discount${named(got.code)}` },
  { method: "POST", path: /^\/campaigns\/[^/]+\/send$/, what: ({ got }) => `sent the email${named(got.subject)}` },
  { method: "POST", path: /^\/shipping-zones$/, what: ({ got }) => `added the delivery area${named(got.name)}` },
  { method: "PUT", path: /^\/shipping-zones\/[^/]+$/, what: ({ got }) => `changed the delivery area${named(got.name)}` },
  { method: "DELETE", path: /^\/shipping-zones\/[^/]+$/, what: () => "deleted a delivery area" },
  { method: "POST", path: /^\/theme\/publish$/, what: () => "published a new look" },
  { method: "PUT", path: /^\/site\/menu$/, what: () => "changed the menu" },
  { method: "POST", path: /^\/orders\/[^/]+\/refund$/, what: ({ got }) => `refunded order #${got.orderNumber}` },
  { method: "PATCH", path: /^\/orders\/[^/]+\/status$/, what: ({ got }) => (got.status === "cancelled" ? `cancelled order #${got.orderNumber}` : null) },
  { method: "DELETE", path: /^\/customers\/[^/]+$/, what: () => "deleted a customer's personal data" },
  { method: "GET", path: /^\/orders\/export$/, what: () => "downloaded the orders" },
  { method: "GET", path: /^\/customers\/export$/, what: () => "downloaded the customers" },
  { method: "GET", path: /^\/data$/, what: () => "downloaded all the shop's data" },
  { method: "POST", path: /^\/deletion$/, what: () => "asked to delete the shop" },
  { method: "DELETE", path: /^\/deletion$/, what: () => "kept the shop after all" },
];

const lastPart = (path: string) => decodeURIComponent(path.split("/").at(-1) ?? "");

/**
 * Mounted at /stores/:storeId, before the shop's routers. A change that went through becomes a line of
 * the shop's activity after its answer is sent, so it costs the person making it nothing.
 */
export const watchActivity: RequestHandler = async (req, res, next) => {
  const path = req.path.replace(/\/$/, "");
  const rule = RULES.find((r) => r.method === req.method && r.path.test(path));
  if (!rule) return next();
  const { storeId } = req.params;
  let was: string | undefined;
  try {
    was = await rule.before?.(storeId, lastPart(path));
  } catch (err) {
    logger.warn({ err: errorMessage(err) }, "could not read the name of something being deleted");
  }
  let got: Body = {};
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if (body && typeof body === "object") got = body as Body;
    return json(body);
  };
  res.once("finish", () => {
    const userId = (req as Request).userId;
    if (res.statusCode >= 300 || !userId) return;
    const sent = req.body && typeof req.body === "object" ? (req.body as Body) : {};
    const what = rule.what({ sent, got, id: lastPart(path), was });
    if (what) void activityService.add(storeId, userId, what);
  });
  next();
};
