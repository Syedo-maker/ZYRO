import { Link } from 'react-router-dom'

export interface FilterTab {
  key: string
  label: string
  to: string
  count?: number
}

/**
 * The row of views above a list. Real links, so each view has its own address: it can be bookmarked,
 * opened in a new tab, and the back button returns to it.
 */
export function FilterTabs({ label, tabs, current }: { label: string; tabs: FilterTab[]; current: string }) {
  return (
    <nav aria-label={label} className="overflow-x-auto border-b border-border px-2">
      <ul role="list" className="flex">
        {tabs.map((t) => {
          const active = t.key === current
          return (
            <li key={t.key}>
              <Link
                to={t.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm -outline-offset-2 ${
                  active ? 'border-brand-ink font-semibold text-text' : 'border-transparent font-medium text-text-secondary hover:text-text'
                }`}
              >
                {t.label}
                {t.count !== undefined && <span className="tabular-nums text-text-muted">{t.count}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
