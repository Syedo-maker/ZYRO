import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

/**
 * "Back to ...": a plain link to a page's fixed parent (the way-back rule, December 2026). A real
 * link, never the browser history, so it works after a refresh, in a new tab and from the keyboard,
 * and the browser's own back button keeps working as usual. At least 44 px tall for a thumb.
 */
export function BackLink({ to, label, className = '' }: { to: string; label: string; className?: string }) {
  return (
    <Link
      to={to}
      className={`inline-flex min-h-11 max-w-full items-center gap-1.5 self-start rounded-control text-sm font-semibold text-text-secondary transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${className}`}
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
      <span className="min-w-0 break-words">{label}</span>
    </Link>
  )
}
