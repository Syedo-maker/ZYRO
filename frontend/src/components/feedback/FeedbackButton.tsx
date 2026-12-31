import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { FeedbackDialog } from './FeedbackDialog'

const TONES = {
  // In ZYRO's footer, matching the links beside it.
  link: 'min-h-11 text-sm hover:text-text hover:no-underline',
  // In the dashboard's sidebar, matching its other rows.
  menu: 'min-h-11 w-full gap-3 px-3.5 text-sm font-medium text-on-inverse-secondary hover:bg-subtle hover:text-on-inverse hover:no-underline lg:min-h-9',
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
        {tone !== 'link' && <MessageSquare aria-hidden="true" className={tone === 'footer' ? 'h-3.5 w-3.5' : tone === 'menu' ? 'h-[18px] w-[18px]' : 'h-4 w-4'} strokeWidth={1.75} />}
        Send feedback
      </button>
      {/* Kept mounted while closed, so an unsent message is still there when the form is opened again. */}
      <FeedbackDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}
