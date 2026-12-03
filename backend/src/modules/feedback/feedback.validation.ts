import { z } from "zod";

/**
 * Send feedback (2026-12). Every rule is checked here on the server; the form in the web app checks
 * the same limits only to help the sender (frontend/src/lib/feedback.ts).
 */
export const FEEDBACK_TYPES = ["bug", "idea", "confusing", "praise"] as const;
export const FEEDBACK_STATUSES = ["new", "seen", "done"] as const;
export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 1000;
export const NOTE_MAX = 2000;

export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

// Control characters other than tab and new line have no place in a message and can upset viewers.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const sendFeedbackSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    type: z.enum(FEEDBACK_TYPES),
    message: z
      .string()
      .transform((s) => s.replace(CONTROL, "").trim())
      .pipe(z.string().min(MESSAGE_MIN, `message: at least ${MESSAGE_MIN} characters`).max(MESSAGE_MAX, `message: at most ${MESSAGE_MAX} characters`)),
    contactEmail: z
      .string()
      .trim()
      .max(254)
      .transform((s) => s.toLowerCase())
      .pipe(z.union([z.literal(""), z.string().email("contactEmail: not an email address")]))
      .optional(),
    // A path only, never a full address or a query string (which can hold a link token).
    pagePath: z.string().trim().max(300).regex(/^\/[^\s?#]*$/, "pagePath: a path such as /store/abc"),
    appVersion: z.string().trim().min(1).max(40).regex(/^[\w.+-]+$/, "appVersion: letters, numbers, dots and dashes"),
    // The hidden field people never see: anything in it means a bot filled the form.
    website: z.string().max(500).optional(),
  })
  .strict();

export type SendFeedback = z.infer<typeof sendFeedbackSchema>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date such as 2026-12-03");

/** Filters for the inbox and the CSV export. */
export const feedbackFiltersSchema = z
  .object({
    type: z.enum(FEEDBACK_TYPES).optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    status: z.enum(FEEDBACK_STATUSES).optional(),
    from: day.optional(),
    to: day.optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export const feedbackListSchema = feedbackFiltersSchema
  .extend({
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
    offset: z.coerce.number().int().min(0).optional().default(0),
  })
  .strict();

export type FeedbackFilters = z.infer<typeof feedbackFiltersSchema>;

export const updateFeedbackSchema = z
  .object({
    status: z.enum(FEEDBACK_STATUSES).optional(),
    adminNote: z.string().trim().max(NOTE_MAX).nullable().optional(),
  })
  .strict()
  .refine((v) => v.status !== undefined || v.adminNote !== undefined, "send a status or a note");
