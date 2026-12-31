import { Prisma } from "@prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { getRedis } from "../../lib/redis";
import { getStorage } from "../../lib/storage";
import { Errors } from "../../errors/AppError";
import { domainService } from "../stores/domain.service";
import { shippable } from "../orders/order.shippable";
import { Product } from "../../models/Product.model";
import { Category } from "../../models/Category.model";
import { Collection } from "../../models/Collection.model";
import { ProductReview } from "../../models/ProductReview.model";
import { AiGeneratedContent } from "../../models/AiGeneratedContent.model";
import { ChatTranscript } from "../../models/ChatTranscript.model";

/**
 * Data lifecycle (production readiness, 2026-11): what an operator needs to answer a store owner
 * leaving, or a person asking for their data or its deletion. An operator runs it through
 * scripts/store-data.ts and scripts/customer-data.ts. On the site, an owner exports and deletes their
 * own shop and answers a customer of it, and anyone exports and deletes their own account.
 *
 *   exportStore     everything a store has, as plain JSON: profile, team, customers, orders with their
 *                   items, payments, refunds and shipments, discount codes, shipping, payment settings,
 *                   theme, catalogue, reviews and AI content. Never password or token hashes. Private
 *                   files (receipts, voice notes) are listed by key, not copied.
 *   deleteStore     the store and everything in it: PostgreSQL (one cascading delete), MongoDB, its
 *                   files in object storage, and its Redis keys. Owner and staff accounts stay (they may
 *                   own other stores or shop elsewhere); erase a person separately if asked.
 *   exportCustomer  one person's data across every store, by email.
 *   eraseCustomer   removes a person's personal data. Orders stay, because a store must keep its sales
 *                   records, but the name, email, phone and address on them are removed; their reviews,
 *                   chat transcripts, payment-receipt images and session tokens are deleted; their account
 *                   is deleted unless they own a store or work in one (then it is kept and reported).
 */

const ERASED = "Erased on request";

/**
 * A person's reviews and chats can be in any store. The MongoDB tenant guard
 * (models/plugins/tenantScope.plugin.ts) refuses a query without a storeId, so these operator-only,
 * cross-store queries say so explicitly rather than slipping past it.
 */
const EVERY_STORE = { $exists: true };

// ---- Stores ----

const BATCH = 500;
/** Rows read a batch at a time, in the order they were made. */
async function* batches<T extends { id: string }>(read: (page: { take: number; skip?: number; cursor?: { id: string }; orderBy: { id: "asc" } }) => Promise<T[]>): AsyncGenerator<T> {
  let last: string | undefined;
  for (;;) {
    const rows = await read({ take: BATCH, orderBy: { id: "asc" }, ...(last ? { cursor: { id: last }, skip: 1 } : {}) });
    yield* rows;
    if (rows.length < BATCH) return;
    last = rows.at(-1)!.id;
  }
}

/** What `storeData` returns, as JSON text, one row at a time. */
export async function* jsonOf(data: Record<string, unknown>): AsyncGenerator<string> {
  let comma = "{";
  for (const [key, value] of Object.entries(data)) {
    yield `${comma}\n${JSON.stringify(key)}: `;
    comma = ",";
    if (value && typeof value === "object" && Symbol.asyncIterator in value) {
      let between = "[";
      for await (const row of value as AsyncIterable<unknown>) {
        yield `${between}\n${JSON.stringify(row)}`;
        between = ",";
      }
      yield between === "[" ? "[]" : "\n]";
    } else yield JSON.stringify(value) ?? "null";
  }
  yield "\n}\n";
}

type Collected<T> = { [K in keyof T]: T[K] extends AsyncIterable<infer R> ? R[] : T[K] };

export async function exportStore(storeId: string) {
  const data: Record<string, unknown> = await storeData(storeId);
  for (const [key, value] of Object.entries(data)) {
    if (!value || typeof value !== "object" || !(Symbol.asyncIterator in value)) continue;
    const rows: unknown[] = [];
    for await (const row of value as AsyncIterable<unknown>) rows.push(row);
    data[key] = rows;
  }
  return data as Collected<Awaited<ReturnType<typeof storeData>>>;
}

/** Everything a store has. The lists that can be long are read only as they are written out. */
export async function storeData(storeId: string) {
  const db = prismaUnscoped;
  const store = await db.tenant.findUnique({ where: { id: storeId } });
  if (!store) throw new Error(`No shop ${storeId}`);
  const where = { tenantId: storeId };
  const [owner, staff, draftOrders, discountCodes, campaigns, shippingZones, paymentSettings, theme, themeVersions, voiceNotes, proofs, locations, stockLevels, pages, policies] = await Promise.all([
    db.user.findUnique({ where: { id: store.ownerId }, select: { id: true, email: true, name: true, createdAt: true } }),
    db.staffMember.findMany({ where, include: { user: { select: { id: true, email: true, name: true } } } }),
    db.draftOrder.findMany({ where: { ...where, status: "OPEN" } }),
    db.discountCode.findMany({ where }),
    db.campaign.findMany({ where, include: { emails: { select: { customerId: true, status: true, sentAt: true } } } }),
    db.shippingZone.findMany({ where }),
    db.paymentSettings.findFirst({ where }),
    db.storeTheme.findFirst({ where }),
    db.storeThemeVersion.findMany({ where }),
    db.voiceNote.findMany({ where, select: { id: true, status: true, transcript: true, audioUrl: true, createdAt: true } }),
    db.paymentProof.findMany({ where, select: { id: true, orderId: true, imageUrl: true, declaredAmount: true, declaredReference: true, status: true, createdAt: true } }),
    db.location.findMany({ where }),
    db.inventoryLevel.findMany({ where }),
    db.storePage.findMany({ where }),
    db.storePolicy.findMany({ where }),
  ]);
  const [products, categories, collections, reviews, aiContent] = await Promise.all([
    Product.find({ storeId }).lean(),
    Category.find({ storeId }).lean(),
    Collection.find({ storeId }).lean(),
    ProductReview.find({ storeId }).lean(),
    AiGeneratedContent.find({ storeId }).lean(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    store,
    owner,
    staff: staff.map((s) => ({ ...s, permissions: s.permissions })),
    customers: batches((page) => db.customer.findMany({ where, ...page })),
    orders: batches((page) => db.order.findMany({ where, ...page, include: { items: true, payments: true, refunds: true, returns: { include: { items: true } }, shipments: { include: { items: true } }, events: true, returnRequests: true } })),
    draftOrders,
    discountCodes,
    campaigns,
    shippingZones,
    paymentSettings,
    theme: { current: theme, versions: themeVersions },
    catalogue: { products, categories, collections },
    stock: { locations, levels: stockLevels },
    stockMovements: batches((page) => db.stockMovement.findMany({ where, ...page })),
    activity: batches((page) => db.shopActivity.findMany({ where, ...page })),
    pages,
    policies,
    reviews,
    aiContent,
    voiceNotes,
    paymentProofs: proofs,
    notes: "Private files (payment receipts, voice notes) are listed by key above; copy them from object storage if needed.",
  };
}

/** Every Redis key that holds this store's data. */
async function storeRedisKeys(storeId: string): Promise<string[]> {
  const redis = getRedis();
  const patterns = [`cart:${storeId}:*`, `chat:ctx:${storeId}:*`, `search:vocab:${storeId}`, `analytics:summary:${storeId}:*`, `ai:cache:${storeId}:*`, `ai:daily:*:store:${storeId}`];
  const keys: string[] = [];
  for (const match of patterns) {
    let cursor = "0";
    do {
      const [next, batch] = await redis.scan(cursor, "MATCH", match, "COUNT", 500);
      keys.push(...batch);
      cursor = next;
    } while (cursor !== "0");
  }
  return keys;
}

/** Clears a store's caches and short-lived data in Redis (carts, chat memory, search, analytics, AI cache). */
export async function clearStoreRedis(storeId: string): Promise<number> {
  const keys = await storeRedisKeys(storeId);
  if (keys.length) await getRedis().del(...keys);
  return keys.length;
}

export async function deleteStore(storeId: string) {
  const store = await prismaUnscoped.tenant.findUnique({ where: { id: storeId }, select: { id: true, customDomain: true } });
  if (!store) throw new Error(`No shop ${storeId}`);
  if (store.customDomain) await domainService.release(store.customDomain);
  const mongo = {
    products: (await Product.deleteMany({ storeId })).deletedCount,
    categories: (await Category.deleteMany({ storeId })).deletedCount,
    collections: (await Collection.deleteMany({ storeId })).deletedCount,
    reviews: (await ProductReview.deleteMany({ storeId })).deletedCount,
    aiContent: (await AiGeneratedContent.deleteMany({ storeId })).deletedCount,
    chatTranscripts: (await ChatTranscript.deleteMany({ storeId })).deletedCount,
  };
  await getStorage().removeStore(storeId);
  const redisKeys = await clearStoreRedis(storeId);
  // Every table hangs off the store with ON DELETE CASCADE (checked in the schema).
  await prismaUnscoped.tenant.delete({ where: { id: storeId } });
  return { storeId, mongo, redisKeys, files: "removed", postgres: "deleted (cascade)" };
}

// ---- People ----

/**
 * Everything of one person, by email. `confirmed` is false for someone asking about an account whose email
 * they have not shown to be theirs: then only what the account itself did, never a guest's orders with that email.
 */
async function personFor(email: string, confirmed: boolean) {
  const normalized = email.trim().toLowerCase();
  const user = await prismaUnscoped.user.findUnique({ where: { email: normalized }, select: { id: true, email: true, name: true, createdAt: true } });
  const customers = await prismaUnscoped.customer.findMany({ where: { OR: [...(confirmed ? [{ email: normalized }] : []), ...(user ? [{ userId: user.id }] : [])] } });
  const orderWhere: Prisma.OrderWhereInput = { OR: [...(confirmed ? [{ guestEmail: normalized }] : []), { customerId: { in: customers.map((c) => c.id) } }] };
  return { normalized, user, customers, orderWhere };
}

const feedbackOf = (email: string, userId: string | undefined, confirmed: boolean): Prisma.FeedbackWhereInput => ({
  OR: [...(confirmed ? [{ contactEmail: email }] : []), ...(userId ? [{ userId }] : [])],
});

export async function exportCustomer(email: string, confirmed = true) {
  const { normalized, user, customers, orderWhere } = await personFor(email, confirmed);
  const orders = await prismaUnscoped.order.findMany({ where: orderWhere, include: { items: true, payments: true, refunds: true, shipments: { include: { items: true } }, returnRequests: true } });
  const reviews = user ? await ProductReview.find({ storeId: EVERY_STORE, customerId: user.id }).lean() : [];
  const chats = user ? await ChatTranscript.find({ storeId: EVERY_STORE, customerId: user.id }).lean() : [];
  const recoveryEmails = !confirmed ? [] : await prismaUnscoped.cartRecoveryEvent.findMany({ where: { customerEmail: normalized }, select: { tenantId: true, status: true, sentAt: true } });
  // Feedback they sent from the site (signed in, or with this contact email). Admin notes are internal.
  const feedback = await prismaUnscoped.feedback.findMany({
    where: feedbackOf(normalized, user?.id, confirmed),
    select: { createdAt: true, rating: true, type: true, message: true, contactEmail: true, pagePath: true },
  });
  const savedAddresses = user ? await prismaUnscoped.savedAddress.findMany({ where: { userId: user.id } }) : [];
  return { exportedAt: new Date().toISOString(), email: normalized, account: user, savedAddresses, customerRecords: customers, orders, reviews, chats, recoveryEmails, feedback };
}

/** Takes a person out of orders and everything around them, in one shop or in all. The sales stay. */
async function anonymise({ email, customerIds, orderWhere, tenantId }: { email: string | null; customerIds: string[]; orderWhere: Prisma.OrderWhereInput; tenantId?: string }) {
  const orders = await prismaUnscoped.order.findMany({ where: orderWhere, select: { id: true, shippingAddress: true } });
  const orderIds = orders.map((o) => o.id);
  const proofs = await prismaUnscoped.paymentProof.findMany({ where: { orderId: { in: orderIds } }, select: { id: true, imageUrl: true } });
  const shop = tenantId ? { tenantId } : {};

  await prismaUnscoped.$transaction(async (tx) => {
    for (const o of orders) {
      // The country stays (sales reports and tax by country); everything that identifies a person goes.
      const country = (o.shippingAddress as { country?: string } | null)?.country ?? null;
      await tx.order.update({ where: { id: o.id }, data: { guestEmail: null, shippingName: ERASED, shippingAddress: country ? { country, erased: true } : { erased: true } } });
    }
    await tx.paymentProof.updateMany({ where: { orderId: { in: orderIds } }, data: { extracted: Prisma.DbNull, declaredReference: null } });
    // The shop's own notes can name the person; the rest of an order's history does not.
    await tx.orderEvent.updateMany({ where: { orderId: { in: orderIds }, type: "note" }, data: { message: ERASED } });
    await tx.returnRequest.updateMany({ where: { orderId: { in: orderIds } }, data: { reason: ERASED, reply: null } });
    await tx.draftOrder.deleteMany({ where: { ...shop, OR: [...(email ? [{ email }] : []), { customerId: { in: customerIds } }] } });
    if (email) {
      await tx.outboxEmail.deleteMany({ where: { ...shop, to: email } });
      await tx.cartRecoveryEvent.deleteMany({ where: { ...shop, customerEmail: email } });
    }
    await tx.customer.updateMany({ where: { id: { in: customerIds } }, data: { name: null, email: null, phone: null, phoneKey: null, note: null, tags: [], offersAgreedAt: null, offersStoppedAt: null } });
  });
  // Receipt images can show a name and an account number.
  for (const p of proofs) await getStorage().remove(p.imageUrl).catch(() => undefined);
  return { orders: orders.length, proofs: proofs.length };
}

/** One customer of one shop, when they ask the shop for a copy of what it knows. */
export async function exportShopCustomer(tenantId: string, customerId: string) {
  const customer = await prismaUnscoped.customer.findFirst({ where: { tenantId, id: customerId } });
  if (!customer) throw Errors.notFound("Customer");
  const [orders, returnRequests, reviews] = await Promise.all([
    prismaUnscoped.order.findMany({ where: { tenantId, customerId }, include: { items: true, payments: { select: { method: true, amount: true, currency: true, status: true, paidAt: true } }, refunds: { select: { amount: true, createdAt: true } }, shipments: { include: { items: true } } }, orderBy: { createdAt: "asc" } }),
    prismaUnscoped.returnRequest.findMany({ where: { tenantId, order: { customerId } } }),
    customer.userId ? ProductReview.find({ storeId: tenantId, customerId: customer.userId }).lean() : [],
  ]);
  return { exportedAt: new Date().toISOString(), customer, orders, returnRequests, reviews };
}

/** One customer of one shop, when they ask the shop to forget them. Their ZYRO account, if any, is theirs to delete. */
export async function eraseShopCustomer(tenantId: string, customerId: string): Promise<void> {
  const customer = await prismaUnscoped.customer.findFirst({ where: { tenantId, id: customerId }, select: { id: true, email: true, userId: true } });
  if (!customer) throw Errors.notFound("Customer");
  const waiting = await prismaUnscoped.order.count({ where: { tenantId, customerId, ...shippable } });
  if (waiting > 0) throw Errors.conflict("An order of theirs is still waiting to be sent. Send or cancel it first.");
  await anonymise({ email: customer.email, customerIds: [customer.id], orderWhere: { tenantId, customerId }, tenantId });
  if (customer.userId) {
    await ProductReview.deleteMany({ storeId: tenantId, customerId: customer.userId });
    await ChatTranscript.deleteMany({ storeId: tenantId, customerId: customer.userId });
  }
  await prismaUnscoped.customer.delete({ where: { id: customer.id } });
}

export async function eraseCustomer(email: string, confirmed = true) {
  const { normalized, user, customers, orderWhere } = await personFor(email, confirmed);
  const done = await anonymise({ email: confirmed ? normalized : null, customerIds: customers.map((c) => c.id), orderWhere });
  const feedback = (await prismaUnscoped.feedback.deleteMany({ where: feedbackOf(normalized, user?.id, confirmed) })).count;

  let reviews = 0;
  let chats = 0;
  let account: "deleted" | "kept: owns or works in a shop" | "none" = "none";
  if (user) {
    reviews = (await ProductReview.deleteMany({ storeId: EVERY_STORE, customerId: user.id })).deletedCount;
    chats = (await ChatTranscript.deleteMany({ storeId: EVERY_STORE, customerId: user.id })).deletedCount;
    const ownsOrWorks = (await prismaUnscoped.tenant.count({ where: { ownerId: user.id } })) + (await prismaUnscoped.staffMember.count({ where: { userId: user.id } }));
    if (ownsOrWorks === 0) {
      await prismaUnscoped.customer.updateMany({ where: { userId: user.id }, data: { userId: null } });
      await prismaUnscoped.securityAuditEvent.deleteMany({ where: { userId: user.id } });
      await prismaUnscoped.shopActivity.updateMany({ where: { userId: user.id }, data: { userId: null, who: "Someone who left" } });
      await prismaUnscoped.user.delete({ where: { id: user.id } });
      account = "deleted";
    } else {
      await prismaUnscoped.refreshToken.deleteMany({ where: { userId: user.id } });
      await prismaUnscoped.savedAddress.deleteMany({ where: { userId: user.id } });
      account = "kept: owns or works in a shop";
    }
  }
  return { email: normalized, ordersAnonymised: done.orders, customerRecords: customers.length, receiptImages: done.proofs, reviews, chats, feedback, account };
}
