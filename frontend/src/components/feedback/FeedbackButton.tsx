import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { FeedbackDialog } from './FeedbackDialog'

const TONES = {
  // On the dark landing footer.
  inverse: 'min-h-11 text-sm font-medium text-on-inverse-secondary hover:text-on-inverse',
  // In the dashboard header, matching its other links.
  header: 'min-h-11 min-w-11 justify-center text-sm font-semibold text-text-secondary hover:text-text',
  // In a demo shop's footer, beside its small legal links.
  footer: 'min-h-6 text-xs underline underline-offset-2 hover:text-text',
  // On a light page, as a link-like action (the shop directory, the contact page).
  plain: 'min-h-11 text-sm font-semibold text-brand-ink hover:text-brand-ink-hover',
} as const

/** "Send feedback": opens the feedback form (2026-12). A real button, so it works from the keyboard. */
export function FeedbackButton({ tone, className = '' }: { tone: keyof typeof TONES; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1.5 rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${TONES[tone]} ${className}`}
      >
        <MessageSquare aria-hidden="true" className={tone === 'footer' ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={1.75} />
        {/* In the dashboard header on a phone only the icon shows; the name is still read out. */}
        <span className={tone === 'header' ? 'sr-only sm:not-sr-only' : undefined}>Send feedback</span>
      </button>
      {/* Kept mounted while closed, so an unsent message is still there when the form is opened again. */}
      <FeedbackDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}
