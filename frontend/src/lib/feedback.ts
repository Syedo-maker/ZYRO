/**
 * Send feedback (2026-12): the form's rules and labels. The API checks the same limits again
 * (backend/src/modules/feedback/feedback.validation.ts); these only help the sender before they send.
 */
export const FEEDBACK_TYPES = ['bug', 'idea', 'confusing', 'praise'] as const
export type FeedbackType = (typeof FEEDBACK_TYPES)[number]
/** What the contact page sends: no stars, and always an email to answer to. */
export type ContactType = 'question' | 'report'
export type MessageType = FeedbackType | ContactType
/** Everything the inbox holds, what needs an answer first. */
export const MESSAGE_TYPES: readonly MessageType[] = ['question', 'report', ...FEEDBACK_TYPES]
export const FEEDBACK_STATUSES = ['new', 'seen', 'done'] as const
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]

export const TYPE_LABELS: Record<MessageType, string> = { question: 'Question', report: 'Report', bug: 'Bug', idea: 'Idea', confusing: 'Confusing', praise: 'Praise' }
export const STATUS_LABELS: Record<FeedbackStatus, string> = { new: 'New', seen: 'Seen', done: 'Done' }

export const MESSAGE_MIN = 10
export const MESSAGE_MAX = 1000

export interface FeedbackForm {
  rating: number
  type: FeedbackType | ''
  message: string
  contactEmail: string
}

export type FeedbackErrors = Partial<Record<'rating' | 'type' | 'message' | 'contactEmail', string>>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** What is wrong with the form, field by field, in words a person can act on. Empty when it can be sent. */
export function validateFeedback(form: FeedbackForm): FeedbackErrors {
  const errors: FeedbackErrors = {}
  if (!Number.isInteger(form.rating) || form.rating < 1 || form.rating > 5) errors.rating = 'Choose from 1 to 5 stars.'
  if (!form.type) errors.type = 'Choose what kind of feedback this is.'
  const length = form.message.trim().length
  if (length < MESSAGE_MIN) errors.message = `Write at least ${MESSAGE_MIN} characters (${length} so far).`
  else if (length > MESSAGE_MAX) errors.message = `Keep it to ${MESSAGE_MAX} characters (${length} now).`
  const email = form.contactEmail.trim()
  if (email && (email.length > 254 || !EMAIL.test(email))) errors.contactEmail = 'This does not look like an email address. Leave it empty if you do not want a reply.'
  return errors
}

export interface ContactForm {
  about: ContactType
  shop: string
  message: string
  email: string | null
}
export type ContactErrors = Partial<Record<'shop' | 'message' | 'email', string>>

/** The shop of a report goes above the message, on its own line. */
export const contactMessage = (form: ContactForm) => (form.about === 'report' ? `Shop: ${form.shop.trim()}\n\n${form.message.trim()}` : form.message.trim())

export function validateContact(form: ContactForm): ContactErrors {
  const errors: ContactErrors = {}
  if (form.about === 'report' && !form.shop.trim()) errors.shop = 'Which shop is it?'
  if (form.message.trim().length < MESSAGE_MIN) errors.message = 'Tell us a little more.'
  if (!EMAIL.test(form.email?.trim() ?? '')) errors.email = 'Enter an email address we can answer to.'
  return errors
}

/**
 * The page the feedback is about: its path only. A query string or a #fragment can hold a link token
 * (a password reset, a review link), so they are never sent.
 */
export function pagePathOf(pathname: string): string {
  const path = pathname.split(/[?#]/)[0].replace(/\s/g, '')
  const clean = path.startsWith('/') ? path : `/${path}`
  return clean.slice(0, 300)
}

/** "4.3 / 5" for the inbox, or a dash when there is nothing to average. */
export function ratingLabel(average: number | null): string {
  return average === null ? 'No ratings yet' : `${average.toFixed(1)} / 5`
}

/** The inbox's filters as a query string, leaving out the empty ones. */
export function filterQuery(filters: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== '') params.set(key, String(value))
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}
