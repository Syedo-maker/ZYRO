import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

/**
 * "Back to ...": the one way back, the same pill in the same place on every page of ZYRO, first on the page
 * and above its title (documentation/Front_End_Plan.md). One per page. A real link to a fixed page,
 * never the browser history, so it works after a refresh, in a new tab and from the keyboard, and the
 * browser's own back button keeps working as usual. A long name stays on one line and ends in "...",
 * with the full text in the tooltip.
 */
export function BackLink({ to, label, className = '', onClick }: { to: string; label: string; className?: string; onClick?: () => void }) {
  return (
    <Link
      to={to}
      title={label}
      onClick={onClick}
      className={`inline-flex min-h-11 max-w-full items-center gap-2 self-start rounded-full border border-border-input bg-surface pl-3.5 pr-5 text-sm font-semibold text-text hover:bg-subtle print:hidden ${className}`}
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.25} />
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  )
}
