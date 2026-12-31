import { SHOP_URL_FIELDS } from "../../lib/shopUrl";
import { Prisma } from "@prisma/client";
import { prisma, prismaUnscoped } from "../../lib/prisma";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { Errors } from "../../errors/AppError";
import { planService } from "../billing/plan.service";
import { statusOf } from "../discounts/discount.rules";
import { canReceive } from "../messages/outbox.service";
import { renderCampaign } from "./campaign.email";
import { wakeCampaigns } from "./campaign.sender";
import type { CampaignInput } from "./campaign.routes";

const DAY = 86_400_000;
/** Someone who has not ordered for this long is "away". */
const AWAY_DAYS = 90;
/** An order counts as coming from an email when its reader placed it within this many days. */
const CREDIT_DAYS = 7;

/** People this shop may email: they agreed, and have not stopped it. */
const AGREED = (tenantId: string) => Prisma.sql`c."tenantId" = ${tenantId} AND c."email" IS NOT NULL AND c."offersAgreedAt" IS NOT NULL AND c."offersStoppedAt" IS NULL`;
const ordersOf = (tenantId: string) => Prisma.sql`FROM "Order" o WHERE o."tenantId" = ${tenantId} AND o."customerId" = c."id" AND o."status" <> 'CANCELLED'`;

/** all; repeat: ordered twice or more; away: ordered before, but not for 90 days; tag:NAME. */
function groupSql(tenantId: string, audience: string): Prisma.Sql {
  if (audience === "repeat") return Prisma.sql`(SELECT count(*) ${ordersOf(tenantId)}) >= 2`;
  if (audience === "away") return Prisma.sql`(SELECT max(o."createdAt") ${ordersOf(tenantId)}) < ${new Date(Date.now() - AWAY_DAYS * DAY)}`;
  if (audience.startsWith("tag:")) return Prisma.sql`${audience.slice(4)} = ANY(c."tags")`;
  return Prisma.sql`TRUE`;
}

/** The people in a group who can really get an email. */
async function readers(tenantId: string, audience: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string; email: string }[]>`SELECT c."id", c."email" FROM "Customer" c WHERE ${AGREED(tenantId)} AND ${groupSql(tenantId, audience)}`;
  return rows.filter((r) => canReceive(r.email)).map((r) => r.id);
}

const include = { discountCode: true } satisfies Prisma.CampaignInclude;
type Row = Prisma.CampaignGetPayload<{ include: typeof include }>;

const present = (c: Row) => ({
  id: c.id,
  subject: c.subject,
  body: c.body,
  audience: c.audience,
  discountCodeId: c.discountCodeId,
  discountCode: c.discountCode?.code ?? null,
  status: c.status.toLowerCase(),
  createdAt: c.createdAt,
  sentAt: c.sentAt,
});

/** Per campaign: how many it went to, and what those people ordered in the week after. */
async function results(tenantId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, { recipients: number; sent: number; failed: number; orders: number; sales: number }>();
  const rows = await prisma.$queryRaw<{ id: string; recipients: number; sent: number; failed: number; orders: number; sales: string }[]>`
    SELECT e."campaignId" AS id, count(*)::int AS recipients,
           count(*) FILTER (WHERE e."status" = 'SENT')::int AS sent, count(*) FILTER (WHERE e."status" = 'FAILED')::int AS failed,
           COALESCE(sum(b."orders"), 0)::int AS orders, COALESCE(sum(b."sales"), 0)::text AS sales
    FROM "CampaignEmail" e
    LEFT JOIN LATERAL (
      SELECT count(*) AS "orders", sum(o."total") AS "sales" FROM "Order" o
      WHERE o."tenantId" = ${tenantId} AND o."customerId" = e."customerId" AND o."channel" = 'ONLINE' AND o."status" <> 'CANCELLED'
        AND o."createdAt" >= e."sentAt" AND o."createdAt" < e."sentAt" + make_interval(days => ${CREDIT_DAYS}::int)
    ) b ON e."status" = 'SENT'
    WHERE e."tenantId" = ${tenantId} AND e."campaignId" IN (${Prisma.join(ids)})
    GROUP BY 1`;
  return new Map(rows.map(({ id, sales, ...r }) => [id, { ...r, sales: Number(sales) }]));
}

async function find(tenantId: string, id: string): Promise<Row> {
  const row = await prisma.campaign.findFirst({ where: { id, tenantId }, include });
  if (!row) throw Errors.notFound("Email");
  return row;
}

/** A code of this shop that shoppers can type today. */
async function usableDiscount(tenantId: string, id: string | null | undefined) {
  if (!id) return null;
  const d = await prisma.discountCode.findFirst({ where: { id, tenantId, automatic: false } });
  if (!d) throw Errors.notFound("Discount");
  if (statusOf({ type: d.type, value: Number(d.value), active: d.active, startsAt: d.startsAt, expiresAt: d.expiresAt, usageLimit: d.usageLimit, usageCount: d.usageCount }, new Date()) !== "active") {
    throw Errors.validation(`The code ${d.code} cannot be used right now. Choose another, or send without one.`);
  }
  return d;
}

const shopOf = (tenantId: string) => prisma.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true, ...SHOP_URL_FIELDS, currency: true, contactEmail: true, isOpen: true, owner: { select: { emailVerifiedAt: true } } } });

export const campaignService = {
  async list(tenantId: string) {
    const rows = await prisma.campaign.findMany({ where: { tenantId }, include, orderBy: { createdAt: "desc" }, take: 100 });
    const [figures, shop] = await Promise.all([results(tenantId, rows.filter((r) => r.status !== "DRAFT").map((r) => r.id)), shopOf(tenantId)]);
    return { currency: shop.currency, data: rows.map((r) => ({ ...present(r), results: figures.get(r.id) ?? null })) };
  },

  async get(tenantId: string, id: string) {
    const row = await find(tenantId, id);
    return { ...present(row), results: (await results(tenantId, [id])).get(id) ?? null };
  },

  /** Who can be written to, by group, and how many emails are left this month. */
  async groups(tenantId: string) {
    const [people, allowance] = await Promise.all([
      prisma.$queryRaw<{ email: string; tags: string[]; repeat: boolean; away: boolean | null }[]>`
        SELECT c."email", c."tags", ${groupSql(tenantId, "repeat")} AS "repeat", ${groupSql(tenantId, "away")} AS "away" FROM "Customer" c WHERE ${AGREED(tenantId)}`,
      planService.marketingEmails(tenantId),
    ]);
    const able = people.filter((p) => canReceive(p.email));
    const tags = new Map<string, number>();
    for (const t of able.flatMap((p) => p.tags)) tags.set(t, (tags.get(t) ?? 0) + 1);
    return {
      groups: [
        { audience: "all", people: able.length },
        { audience: "repeat", people: able.filter((p) => p.repeat).length },
        { audience: "away", people: able.filter((p) => p.away).length },
        ...[...tags].sort((a, b) => b[1] - a[1]).slice(0, 50).map(([t, people]) => ({ audience: `tag:${t}`, people })),
      ],
      allowance,
      emailReady: emailStatus().configured,
    };
  },

  async create(tenantId: string, userId: string, input: CampaignInput) {
    await usableDiscount(tenantId, input.discountCodeId);
    const { id } = await prisma.campaign.create({ data: { ...input, tenantId, createdByUserId: userId } });
    return this.get(tenantId, id);
  },

  async update(tenantId: string, id: string, input: CampaignInput) {
    await usableDiscount(tenantId, input.discountCodeId);
    const { count } = await prisma.campaign.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: input });
    if (count === 0) {
      await find(tenantId, id);
      throw Errors.conflict("This email has been sent, so it cannot be changed");
    }
    return this.get(tenantId, id);
  },

  async remove(tenantId: string, id: string) {
    const { count } = await prisma.campaign.deleteMany({ where: { id, tenantId, status: "DRAFT" } });
    if (count === 0) {
      await find(tenantId, id);
      throw Errors.conflict("This email has been sent, so it stays in the list");
    }
  },

  /** What the email looks like, before it is saved. */
  async preview(tenantId: string, input: CampaignInput) {
    const [shop, discount] = await Promise.all([shopOf(tenantId), usableDiscount(tenantId, input.discountCodeId)]);
    return { html: renderCampaign(input, shop, discount).html };
  },

  /** Sends it to the person who asks, and nobody else. */
  async test(tenantId: string, userId: string, id: string) {
    const [row, shop, user] = await Promise.all([find(tenantId, id), shopOf(tenantId), prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })]);
    const email = renderCampaign(row, shop, row.discountCode);
    await getEmailGateway().send({ to: user.email, ...email, subject: `Test: ${email.subject}` });
    return { to: user.email };
  },

  /**
   * Starts sending: one row per reader, written in one transaction with the change of status, so it goes
   * out once however often the button is pressed. The worker does the rest (campaign.sender.ts).
   */
  async send(tenantId: string, id: string) {
    const [row, shop] = await Promise.all([find(tenantId, id), shopOf(tenantId)]);
    if (row.status !== "DRAFT") throw Errors.conflict("This email has already been sent");
    if (!emailStatus().configured) throw Errors.serviceUnavailable("Email sending is not set up yet, so nothing was sent.");
    if (!shop.isOpen) throw Errors.conflict("Your shop is closed. Open it before you invite people in.");
    if (!shop.owner.emailVerifiedAt) throw Errors.conflict("The shop's owner must confirm their email address first");
    await usableDiscount(tenantId, row.discountCodeId);
    const people = await readers(tenantId, row.audience);
    if (people.length === 0) throw Errors.validation("Nobody in this group has agreed to emails yet");

    await prisma.$transaction(async (tx) => {
      // One at a time per shop, so two campaigns cannot both count the same allowance.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`campaign:${tenantId}`}))`;
      await planService.assertCanEmail(tenantId, people.length, tx);
      const { count } = await tx.campaign.updateMany({ where: { id, tenantId, status: "DRAFT" }, data: { status: "SENDING", sentAt: new Date() } });
      if (count === 0) throw Errors.conflict("This email has already been sent");
      await tx.campaignEmail.createMany({ data: people.map((customerId) => ({ tenantId, campaignId: id, customerId })) });
    });
    wakeCampaigns();
    return this.get(tenantId, id);
  },
};
