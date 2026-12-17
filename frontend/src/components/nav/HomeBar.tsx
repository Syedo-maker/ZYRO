import { Link } from 'react-router-dom'

/**
 * The thin bar above a public page that gives a signed-in owner, staff member or platform admin a
 * plain way back to their own home ("Back to dashboard", "Back to Platform"). The same look as the
 * owner's "You are viewing your store as shoppers see it" bar. A real link to a fixed address.
 */
export function HomeBar({ name, message, to, label, inner = 'max-w-[1120px] px-4 sm:px-10' }: { name: string; message: string; to: string; label: string; inner?: string }) {
  return (
    <div role="region" aria-label={name} className="border-b border-border bg-surface-2 text-sm">
      <div className={`mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 ${inner}`}>
        <p className="text-text-secondary">{message}</p>
        <Link to={to} className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4 hover:text-brand-ink">
          {label}
        </Link>
      </div>
    </div>
  )
}

