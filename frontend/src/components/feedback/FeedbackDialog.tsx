import { useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { CheckCircle2, Star } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Button } from '../ui/Button'
import { Alert } from '../ui/Alert'
import { FIELD } from '../ui/Input'
import { ApiError } from '../../lib/apiClient'
import { feedbackApi } from '../../lib/feedbackApi'
import { FEEDBACK_TYPES, MESSAGE_MAX, TYPE_LABELS, pagePathOf, validateFeedback, type FeedbackErrors, type FeedbackForm } from '../../lib/feedback'

const EMPTY: FeedbackForm = { rating: 0, type: '', message: '', contactEmail: '' }

/** Why a send failed, in words that say what to do next. What was typed always stays in the form. */
function sendError(err: unknown): string {
  if (err instanceof ApiError && err.status === 429) return 'You have sent a lot of feedback in a short time. Please wait a while and try again. Your message is still here.'
  if (err instanceof ApiError && err.status === 400) return `The feedback could not be sent: ${err.detail ?? err.message}`
  return 'Your feedback could not be sent just now. Please check your connection and try again. Your message is still here.'
}

/**
 * The "Send feedback" form (2026-12): stars, a type, a message and an optional email. The page's path
 * and the app version go with it; nothing else is collected.
 */
export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pathname } = useLocation()
  const id = useId()
  const [form, setForm] = useState<FeedbackForm>(EMPTY)
  const [errors, setErrors] = useState<FeedbackErrors>({})
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const honeypot = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const set = <K extends keyof FeedbackForm>(key: K, value: FeedbackForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const close = () => {
    onClose()
    // A sent form starts fresh next time; an unsent one keeps what was typed.
    if (sent) {
      setForm(EMPTY)
      setSent(false)
    }
    setFailed(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const found = validateFeedback(form)
    setErrors(found)
    setFailed(null)
    if (Object.keys(found).length > 0) {
      // Move to the first field that needs attention, so keyboard and screen reader users land on it.
      const first = (['rating', 'type', 'message', 'contactEmail'] as const).find((k) => found[k])
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus()
      return
    }
    setSending(true)
    try {
      await feedbackApi.send({
        rating: form.rating,
        type: form.type as (typeof FEEDBACK_TYPES)[number],
        message: form.message.trim(),
        contactEmail: form.contactEmail.trim() || undefined,
        pagePath: pagePathOf(pathname),
        appVersion: __APP_VERSION__,
        website: honeypot.current?.value || undefined,
      })
      setSent(true)
    } catch (err) {
      setFailed(sendError(err))
    } finally {
      setSending(false)
    }
  }

  const described = (key: keyof FeedbackErrors, ...more: string[]) => [errors[key] ? `${id}-${key}-error` : '', ...more].filter(Boolean).join(' ') || undefined
  const fieldError = (key: keyof FeedbackErrors) =>
    errors[key] ? (
      <p id={`${id}-${key}-error`} className="text-xs font-medium text-danger">
        {errors[key]}
      </p>
    ) : null
  const length = form.message.trim().length

  return (
    <Dialog open={open} onClose={close} title={sent ? 'Thank you' : 'Send feedback'} size="lg">
      {/* Nothing is on the page while it is closed (the typed text lives in state), so a page's own
          form stays the only form there. */}
      {!open ? null : sent ? (
        <div className="flex flex-col gap-4" role="status">
          <p className="flex items-start gap-3 text-sm text-text-secondary">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            Thank you, your feedback has been sent. We read every message.
            {form.contactEmail.trim() ? ' If we have a question, we will write to the email you gave.' : ''}
          </p>
          <div className="flex justify-end">
            <Button type="button" onClick={close} autoFocus>
              Close
            </Button>
          </div>
        </div>
      ) : (
        <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-5">
          <p className="text-sm text-text-secondary">Tell us what works, what does not, or what you would like. It helps us make Zyro better.</p>

          <fieldset className="flex flex-col gap-2" aria-describedby={described('rating')}>
            <legend className="mb-1 text-xs font-semibold text-text-secondary">How was it? (required)</legend>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer">
                  <input
                    type="radio"
                    name={`${id}-rating`}
                    value={n}
                    checked={form.rating === n}
                    onChange={() => set('rating', n)}
                    data-field={n === 1 ? 'rating' : undefined}
                    aria-invalid={errors.rating ? true : undefined}
                    className="peer sr-only"
                  />
                  <span className="sr-only">{n === 1 ? '1 star' : `${n} stars`}</span>
                  <Star
                    aria-hidden="true"
                    className={`h-9 w-9 rounded-control p-1 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-ring ${
                      form.rating >= n ? 'fill-accent text-accent-ink' : 'text-text-muted hover:text-text'
                    }`}
                    strokeWidth={1.75}
                  />
                </label>
              ))}
            </div>
            {fieldError('rating')}
          </fieldset>

          <fieldset className="flex flex-col gap-2" aria-describedby={described('type')}>
            <legend className="mb-1 text-xs font-semibold text-text-secondary">What kind of feedback? (required)</legend>
            <div className="flex flex-wrap gap-2">
              {FEEDBACK_TYPES.map((t, i) => (
                <label key={t} className="cursor-pointer">
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={t}
                    checked={form.type === t}
                    onChange={() => set('type', t)}
                    data-field={i === 0 ? 'type' : undefined}
                    aria-invalid={errors.type ? true : undefined}
                    className="peer sr-only"
                  />
                  <span className="inline-flex min-h-11 items-center rounded-full border border-border-input px-4 text-sm font-medium text-text-secondary transition-colors peer-checked:border-brand-ink peer-checked:bg-brand-soft peer-checked:text-text peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring hover:border-text/40">
                    {TYPE_LABELS[t]}
                  </span>
                </label>
              ))}
            </div>
            {fieldError('type')}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-message`} className="text-xs font-semibold text-text-secondary">
              Your message (required, 10 to 1000 characters)
            </label>
            <textarea
              id={`${id}-message`}
              data-field="message"
              rows={5}
              maxLength={MESSAGE_MAX + 200}
              value={form.message}
              onChange={(e) => set('message', e.target.value)}
              aria-invalid={errors.message ? true : undefined}
              aria-describedby={described('message', `${id}-count`)}
              className={`${FIELD} min-h-28 resize-y py-2.5 ${errors.message ? 'border-danger' : 'border-border-input'}`}
            />
            <p id={`${id}-count`} className={`text-xs ${length > MESSAGE_MAX ? 'text-danger' : 'text-text-muted'}`}>
              {length} / {MESSAGE_MAX}
            </p>
            {fieldError('message')}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-email`} className="text-xs font-semibold text-text-secondary">
              Email (optional)
            </label>
            <input
              id={`${id}-email`}
              data-field="contactEmail"
              type="email"
              autoComplete="email"
              value={form.contactEmail}
              onChange={(e) => set('contactEmail', e.target.value)}
              aria-invalid={errors.contactEmail ? true : undefined}
              aria-describedby={described('contactEmail', `${id}-email-why`)}
              className={`h-11 ${FIELD} ${errors.contactEmail ? 'border-danger' : 'border-border-input'}`}
            />
            <p id={`${id}-email-why`} className="text-xs text-text-muted">
              Only if you would like a reply. We use it for nothing else.
            </p>
            {fieldError('contactEmail')}
          </div>

          {/* A field people never see. Bots that fill in every field fill this one too. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Website
              <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
            </label>
          </div>

          <p className="rounded-control bg-subtle px-3.5 py-3 text-xs leading-relaxed text-text-secondary">
            <strong className="font-semibold text-text">What we keep:</strong> your rating, the type, your message, the email if you give one, the page you were on and the
            app version. If you are signed in, your account is linked. Your IP address is not stored. Only the Zyro team reads feedback, never the shop owners.
          </p>

          {failed && <Alert>{failed}</Alert>}

          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={sending}>
              Send feedback
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
