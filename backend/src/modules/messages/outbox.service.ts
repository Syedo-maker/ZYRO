import type { OutboxEmail, Prisma } from "@prisma/client";
import { prismaUnscoped, type PrismaTx } from "../../lib/prisma";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { errorMessage, logger } from "../../lib/logger";

/**
 * Order emails. queueEmail writes a row in the same transaction as the change it announces, so an email
 * exists if and only if the change happened. sendDueEmails (the worker) then sends it, with retries.
 *
 * Each row is claimed before it is sent, so two workers never send the same one. The one gap no mail
 * provider closes: a worker that dies after the provider took the message and before it was marked sent
 * leaves it claimed, and it is sent again ten minutes later.
 */

export type ShopperEmail = "order_placed" | "payment_received" | "shipped" | "delivered" | "refunded" | "cancelled" | "return_approved" | "return_declined" | "receipt";
export type MerchantEmail = "new_order" | "return_requested";
export type EmailKind = ShopperEmail | MerchantEmail;

/** Addresses that can never receive mail (RFC 2606, and the demo shops' own). Sending to them only hurts the sender's reputation. */
const UNDELIVERABLE = /@(?:.+\.)?(?:example\.(?:com|org|net)|[^@]+\.(?:test|example|invalid|localhost|local))$/i;
export const canReceive = (email: string | null | undefined): email is string => !!email && !UNDELIVERABLE.test(email);

/** Set by the running app (lib/emailQueue.ts) so an email goes out in seconds instead of at the next sweep. */
let wake: () => void = () => {};
export const setEmailWake = (fn: () => void) => void (wake = fn);

interface QueueArgs<K extends EmailKind> {
  order: { id: string; tenantId: string; guestEmail?: string | null; customer?: { email: string | null } | null };
  kind: K;
  /** What this email is about, unique within its kind: the order, a shipment, a refund. */
  dedupe: string;
  data?: Record<string, unknown>;
}

async function add(tx: PrismaTx, to: string | null | undefined, { order, kind, dedupe, data }: QueueArgs<EmailKind>) {
  if (!canReceive(to)) return;
  await tx.outboxEmail.createMany({
    data: [{ tenantId: order.tenantId, orderId: order.id, kind, to, dedupeKey: `${kind}:${dedupe}`, data: data as Prisma.InputJsonValue | undefined }],
    skipDuplicates: true,
  });
  wake();
}

/** An email to the customer. An order with no email address (a phone order, say) simply has none. */
export const queueEmail = (tx: PrismaTx, args: QueueArgs<ShopperEmail>) => add(tx, args.order.customer?.email ?? args.order.guestEmail, args);

/** The receipt of a sale at the register, to the address the customer gives. Asked for twice in a minute, it goes once. */
export const queueReceipt = (tx: PrismaTx, order: { id: string; tenantId: string }, to: string) =>
  add(tx, to, { order, kind: "receipt", dedupe: `${order.id}:${to}:${Math.floor(Date.now() / 60_000)}` });

/** An email to the shop: its contact address, or the owner's when it has not set one. */
export async function queueMerchantEmail(tx: PrismaTx, args: QueueArgs<MerchantEmail>) {
  const shop = await tx.tenant.findUnique({ where: { id: args.order.tenantId }, select: { contactEmail: true, owner: { select: { email: true } } } });
  await add(tx, shop?.contactEmail ?? shop?.owner.email, args);
}

const MINUTE = 60_000;
/** Waits before the next try; after the last one the email is given up. */
const RETRY_AFTER = [1, 5, 30, 120, 480].map((m) => m * MINUTE);
const CLAIM_EXPIRES_MS = 10 * MINUTE;
/** News this old only confuses: an email that could not go out for two days is not sent at all. */
const TOO_OLD_MS = 48 * 60 * MINUTE;
const BATCH = 50;

export async function sendDueEmails(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const db = prismaUnscoped.outboxEmail;
  const counts = { sent: 0, failed: 0, skipped: 0 };

  if (!emailStatus().configured) {
    const { count } = await db.updateMany({ where: { status: "PENDING" }, data: { status: "SKIPPED", lastError: "Email sending is not set up" } });
    return { ...counts, skipped: count };
  }
  await db.updateMany({ where: { status: "SENDING", claimedAt: { lt: new Date(now.getTime() - CLAIM_EXPIRES_MS) } }, data: { status: "PENDING" } });
  counts.failed += (await db.updateMany({ where: { status: "PENDING", createdAt: { lt: new Date(now.getTime() - TOO_OLD_MS) } }, data: { status: "FAILED", lastError: "Too old to send" } })).count;

  // Loaded here so that writing an order never pulls in the templates.
  const { renderOrderEmail } = await import("./order.emails");
  let due: OutboxEmail[];
  // Until nothing is due: a row that was tried is sent, given up, or due later than `now`.
  do {
    due = await db.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: now } }, orderBy: { createdAt: "asc" }, take: BATCH });
    for (const row of due) {
      const claim = await db.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "SENDING", claimedAt: new Date(), attempts: { increment: 1 } } });
      if (claim.count === 0) continue;
      try {
        const message = await renderOrderEmail(row);
        if (!message) {
          await db.updateMany({ where: { id: row.id }, data: { status: "SKIPPED", lastError: "Nothing left to say" } });
          counts.skipped++;
          continue;
        }
        await getEmailGateway().send({ to: row.to, ...message });
        await db.updateMany({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), lastError: null } });
        counts.sent++;
      } catch (err) {
        const wait = RETRY_AFTER[row.attempts];
        const lastError = errorMessage(err).slice(0, 500);
        await db.updateMany({
          where: { id: row.id },
          data: wait === undefined ? { status: "FAILED", lastError } : { status: "PENDING", nextAttemptAt: new Date(now.getTime() + wait), lastError },
        });
        if (wait === undefined) counts.failed++;
        logger.warn({ emailId: row.id, kind: row.kind, attempt: row.attempts + 1, err: lastError }, "an order email could not be sent");
      }
    }
  } while (due.length === BATCH);
  return counts;
}
