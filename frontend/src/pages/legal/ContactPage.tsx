import { useId, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FRAME } from '../../components/frame/frame'
import { SiteFrame } from '../../components/frame/SiteFrame'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { FIELD, Input } from '../../components/ui/Input'
import { useAuth } from '../../context/AuthContext'
import { ApiError } from '../../lib/apiClient'
import { contactMessage, validateContact, type ContactErrors, type ContactForm } from '../../lib/feedback'
import { feedbackApi } from '../../lib/feedbackApi'
import { errorMessage } from '../../lib/ordersApi'
import { usePageMeta } from '../../lib/pageMeta'

const LINK = 'font-semibold text-text underline underline-offset-4'
const ABOUT = [
  { value: 'question', label: 'Ask a question' },
  { value: 'report', label: 'Report a shop' },
] as const

/** Writing to ZYRO. The message lands in the platform's inbox; the answer goes to the email given. */
export function ContactPage() {
  usePageMeta({ title: 'Contact | ZYRO', description: 'Ask ZYRO a question about your shop or your plan, or report a shop or a product.' })
  const id = useId()
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [form, setForm] = useState<ContactForm>({
    about: params.get('about') === 'report' ? 'report' : 'question',
    shop: params.get('shop') ?? '',
    message: '',
    // Until it is typed in, the account's own.
    email: null,
  })
  const [errors, setErrors] = useState<ContactErrors>({})
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const honeypot = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const email = form.email ?? user?.email ?? ''
  const reporting = form.about === 'report'

  const set = (change: Partial<ContactForm>) => {
    setForm((f) => ({ ...f, ...change }))
    setErrors({})
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const filled = { ...form, email }
    const found = validateContact(filled)
    setErrors(found)
    setFailed(null)
    const first = (['shop', 'message', 'email'] as const).find((k) => found[k])
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }
    setSending(true)
    try {
      await feedbackApi.send({
        type: form.about,
        message: contactMessage(filled),
        contactEmail: email.trim(),
        pagePath: '/contact',
        appVersion: __APP_VERSION__,
        website: honeypot.current?.value || undefined,
      })
      setSent(email.trim())
    } catch (err) {
      setFailed(err instanceof ApiError && err.status === 429 ? 'You have sent several messages in a short time. Please try again in an hour. Your message is still here.' : errorMessage(err, 'Your message could not be sent. It is still here, so please try again.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <SiteFrame>
      <div className={`${FRAME} grid items-start gap-x-20 gap-y-14 pb-24 pt-10 lg:grid-cols-[minmax(0,38rem)_minmax(0,1fr)] lg:pt-14`}>
        <div>
          <h1 className="title">Contact</h1>
          {sent ? (
            <div role="status" className="brand-block mt-8 rounded-3xl p-7 sm:p-9">
              <p className="font-serif text-4xl leading-none tracking-tight">Sent.</p>
              <p className="mt-3">A person reads it and answers to <strong className="break-all">{sent}</strong>.</p>
            </div>
          ) : (
            <form ref={formRef} onSubmit={submit} noValidate className="mt-8 flex flex-col gap-5">
              <fieldset>
                <legend className="sr-only">What is it about?</legend>
                <div className="flex flex-wrap gap-2">
                  {ABOUT.map((a) => (
                    <label key={a.value} className="cursor-pointer">
                      <input type="radio" name="about" value={a.value} checked={form.about === a.value} onChange={() => set({ about: a.value })} className="peer sr-only" />
                      <span className="inline-flex min-h-11 items-center rounded-full border border-border-input px-5 text-sm font-semibold text-text-secondary hover:bg-subtle peer-checked:border-text peer-checked:bg-text peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                        {a.label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {reporting && <Input id={`${id}-shop`} name="shop" label="The shop’s name or link" maxLength={150} value={form.shop} onChange={(e) => set({ shop: e.target.value })} error={errors.shop} />}
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-message`} className="text-sm font-medium">{reporting ? 'What is wrong?' : 'Your message'}</label>
                <textarea
                  id={`${id}-message`}
                  name="message"
                  rows={6}
                  maxLength={800}
                  value={form.message}
                  onChange={(e) => set({ message: e.target.value })}
                  aria-invalid={errors.message ? true : undefined}
                  aria-describedby={errors.message ? `${id}-message-error` : undefined}
                  className={`${FIELD} resize-y py-3 ${errors.message ? 'border-danger' : 'border-border-input'}`}
                />
                {errors.message && <span id={`${id}-message-error`} className="text-xs font-medium text-danger">{errors.message}</span>}
              </div>
              <Input id={`${id}-email`} name="email" type="email" autoComplete="email" label="Your email, for our answer" maxLength={254} value={email} onChange={(e) => set({ email: e.target.value })} error={errors.email} />
              {/* A field people never see. Bots that fill in every field fill this one too. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>Website<input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
              </div>
              {failed && <Alert>{failed}</Alert>}
              <Button type="submit" size="lg" loading={sending} className="self-start">Send</Button>
            </form>
          )}
        </div>
        <ul role="list" className="border-t border-border text-text-secondary lg:mt-24">
          <li className="border-b border-border py-5">
            <strong className="block text-text">About an order?</strong>
            Ask the shop you bought from. <Link to="/help/your-order" className={LINK}>How to reach it</Link>
          </li>
          <li className="border-b border-border py-5">
            <strong className="block text-text">Running a shop?</strong>
            The answer may be in <Link to="/help" className={LINK}>Help</Link>
          </li>
        </ul>
      </div>
    </SiteFrame>
  )
}
