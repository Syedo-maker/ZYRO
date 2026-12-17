import { Link } from 'react-router-dom'

/**
 * The thin bar above a public page that gives a signed-in owner, staff member or platform admin a
 * plain way back ("Back to all shops", "Back to dashboard", "Back to Platform"). The same look as the
 * owner's "You are viewing your store as shoppers see it" bar. Real links to fixed addresses; on a
 * narrow screen they wrap onto a second line rather than run off the side.
 */
export function HomeBar({ name, message, links, inner = 'max-w-[1120px] px-4 sm:px-10' }: { name: string; message: string; links: readonly { to: string; label: string }[]; inner?: string }) {
  return (
    <div role="region" aria-label={name} className="border-b border-border bg-surface-2 text-sm">
      <div className={`mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 ${inner}`}>
        <p className="text-text-secondary">{message}</p>
        <div className="flex flex-wrap items-center gap-x-5">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4 hover:text-brand-ink">
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
