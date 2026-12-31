import { SHOP_URL_FIELDS } from "../../lib/shopUrl";
import { prismaUnscoped } from "../../lib/prisma";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { errorMessage, logger } from "../../lib/logger";
import { canReceive } from "../messages/outbox.service";
import { unsubscribeLinks } from "../cart-recovery/unsubscribe.service";
import { renderCampaign } from "./campaign.email";

/** Set by the running app (lib/campaignQueue.ts), so a campaign starts in a second and not at the next sweep. */
let wake: () => void = () => {};
export const setCampaignWake = (fn: () => void) => void (wake = fn);
export const wakeCampaigns = () => wake();

const MINUTE = 60_000;
const RETRY_AFTER = [5, 30, 120].map((m) => m * MINUTE);
const CLAIM_EXPIRES_MS = 10 * MINUTE;
const TOO_OLD_MS = 48 * 60 * MINUTE;
const BATCH = 50;
const AT_ONCE = 5;

/**
 * Sends what is waiting, a few at a time. Each row is claimed first, so two workers never email one person
 * twice, and the person is asked again: whoever stopped the emails since the campaign began gets none.
 */
export async function sendCampaignEmails(now = new Date()): Promise<{ sent: number; failed: number; skipped: number }> {
  const counts = { sent: 0, failed: 0, skipped: 0 };
  const db = prismaUnscoped.campaignEmail;
  if (!emailStatus().configured) return counts; // they wait until it is

  await db.updateMany({ where: { status: "SENDING", claimedAt: { lt: new Date(now.getTime() - CLAIM_EXPIRES_MS) } }, data: { status: "PENDING" } });
  counts.failed += (await db.updateMany({ where: { status: "PENDING", createdAt: { lt: new Date(now.getTime() - TOO_OLD_MS) } }, data: { status: "FAILED", lastError: "Too old to send" } })).count;

  const load = (id: string) =>
    prismaUnscoped.campaign.findUnique({ where: { id }, include: { discountCode: true, tenant: { select: { name: true, ...SHOP_URL_FIELDS, currency: true, contactEmail: true, isOpen: true } } } });
  const campaigns = new Map<string, ReturnType<typeof load>>();

  const sendOne = async (row: { id: string; campaignId: string; tenantId: string; attempts: number }) => {
    const claim = await db.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "SENDING", claimedAt: new Date(), attempts: { increment: 1 } } });
    if (claim.count === 0) return;
    try {
      if (!campaigns.has(row.campaignId)) campaigns.set(row.campaignId, load(row.campaignId));
      const [campaign, email] = await Promise.all([campaigns.get(row.campaignId)!, db.findUnique({ where: { id: row.id }, select: { customer: { select: { id: true, email: true, offersAgreedAt: true, offersStoppedAt: true } } } })]);
      const to = email?.customer;
      if (!campaign || !to || !canReceive(to.email) || !to.offersAgreedAt || to.offersStoppedAt) {
        await db.updateMany({ where: { id: row.id }, data: { status: "SKIPPED", lastError: "No longer agrees to emails" } });
        counts.skipped++;
        return;
      }
      await getEmailGateway().send({ to: to.email, ...renderCampaign(campaign, campaign.tenant, campaign.discountCode, unsubscribeLinks(row.tenantId, { customerId: to.id })) });
      await db.updateMany({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date(), lastError: null } });
      counts.sent++;
    } catch (err) {
      const wait = RETRY_AFTER[row.attempts];
      const lastError = errorMessage(err).slice(0, 500);
      await db.updateMany({ where: { id: row.id }, data: wait === undefined ? { status: "FAILED", lastError } : { status: "PENDING", nextAttemptAt: new Date(now.getTime() + wait), lastError } });
      if (wait === undefined) counts.failed++;
      logger.warn({ campaignId: row.campaignId, attempt: row.attempts + 1, err: lastError }, "a campaign email could not be sent");
    }
  };

  let due: { id: string; campaignId: string; tenantId: string; attempts: number }[];
  do {
    due = await db.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: now } }, orderBy: { createdAt: "asc" }, take: BATCH, select: { id: true, campaignId: true, tenantId: true, attempts: true } });
    for (let i = 0; i < due.length; i += AT_ONCE) await Promise.all(due.slice(i, i + AT_ONCE).map(sendOne));
  } while (due.length === BATCH);

  await prismaUnscoped.campaign.updateMany({ where: { status: "SENDING", emails: { none: { status: { in: ["PENDING", "SENDING"] } } } }, data: { status: "SENT" } });
  return counts;
}
