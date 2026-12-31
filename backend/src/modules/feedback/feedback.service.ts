import type { Prisma } from "@prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { toCsv } from "../../lib/csv";
import { FEEDBACK_STATUSES, FEEDBACK_TYPES, type FeedbackFilters, type SendFeedback } from "./feedback.validation";

/**
 * Send feedback (2026-12). Feedback belongs to the platform, not to any store, so it lives outside the
 * tenant-scoped client and only the platform admin routes read it. Nothing here stores an address.
 */

const EXPORT_LIMIT = 5000;

const select = {
  id: true,
  rating: true,
  type: true,
  message: true,
  contactEmail: true,
  pagePath: true,
  appVersion: true,
  status: true,
  adminNote: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { email: true } },
} satisfies Prisma.FeedbackSelect;

type Row = Prisma.FeedbackGetPayload<{ select: typeof select }>;

const shape = ({ user, ...row }: Row) => ({ ...row, accountEmail: user?.email ?? null });

function where(f: FeedbackFilters): Prisma.FeedbackWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (f.from) createdAt.gte = new Date(`${f.from}T00:00:00.000Z`);
  if (f.to) createdAt.lt = new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);
  return {
    ...(f.type ? { type: f.type } : {}),
    ...(f.rating ? { rating: f.rating } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.from || f.to ? { createdAt } : {}),
    ...(f.q
      ? {
          OR: [
            { message: { contains: f.q, mode: "insensitive" } },
            { contactEmail: { contains: f.q, mode: "insensitive" } },
            { pagePath: { contains: f.q, mode: "insensitive" } },
            { adminNote: { contains: f.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

/** Totals for the top of the inbox: across all feedback, whatever the filters. */
async function summary() {
  const [byStatus, byType, overall] = await Promise.all([
    prismaUnscoped.feedback.groupBy({ by: ["status"], _count: { _all: true } }),
    prismaUnscoped.feedback.groupBy({ by: ["type"], _count: { _all: true } }),
    prismaUnscoped.feedback.aggregate({ _count: { _all: true }, _avg: { rating: true } }),
  ]);
  return {
    total: overall._count._all,
    averageRating: overall._avg.rating === null ? null : Math.round(overall._avg.rating * 10) / 10,
    byStatus: Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, byStatus.find((r) => r.status === s)?._count._all ?? 0])),
    byType: Object.fromEntries(FEEDBACK_TYPES.map((t) => [t, byType.find((r) => r.type === t)?._count._all ?? 0])),
  };
}

export const feedbackService = {
  /** Stores one message. The account is linked only when the sender was signed in. */
  async send(input: SendFeedback, userId: string | undefined) {
    await prismaUnscoped.feedback.create({
      data: {
        rating: input.rating ?? null,
        type: input.type,
        message: input.message,
        contactEmail: input.contactEmail || null,
        pagePath: input.pagePath,
        appVersion: input.appVersion,
        userId: userId ?? null,
      },
    });
  },

  async list(filters: FeedbackFilters & { limit: number; offset: number }) {
    const { limit, offset, ...f } = filters;
    const w = where(f);
    const [rows, total, totals] = await Promise.all([
      prismaUnscoped.feedback.findMany({ where: w, select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit, skip: offset }),
      prismaUnscoped.feedback.count({ where: w }),
      summary(),
    ]);
    return { items: rows.map(shape), total, limit, offset, summary: totals };
  },

  async get(id: string) {
    const row = await prismaUnscoped.feedback.findUnique({ where: { id }, select });
    if (!row) throw Errors.notFound("Feedback");
    return shape(row);
  },

  async update(id: string, change: { status?: string; adminNote?: string | null }) {
    const exists = await prismaUnscoped.feedback.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw Errors.notFound("Feedback");
    const row = await prismaUnscoped.feedback.update({
      where: { id },
      data: {
        ...(change.status !== undefined ? { status: change.status } : {}),
        ...(change.adminNote !== undefined ? { adminNote: change.adminNote ? change.adminNote : null } : {}),
      },
      select,
    });
    return shape(row);
  },

  /** The filtered feedback as CSV (newest first, at most 5,000 rows), safe to open in a spreadsheet. */
  async exportCsv(filters: FeedbackFilters) {
    const rows = await prismaUnscoped.feedback.findMany({ where: where(filters), select, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: EXPORT_LIMIT });
    return toCsv(
      ["Sent (UTC)", "Rating", "Type", "Status", "Message", "Contact email", "Account email", "Page", "App version", "Admin note", "ID"],
      rows.map(shape).map((r) => [r.createdAt, r.rating, r.type, r.status, r.message, r.contactEmail, r.accountEmail, r.pagePath, r.appVersion, r.adminNote, r.id])
    );
  },
};
