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
    <nav aria-label={label} className="overflow-x-auto border-b border-border p-2">
      <ul role="list" className="flex gap-1">
        {tabs.map((t) => {
          const active = t.key === current
          return (
            <li key={t.key}>
              <Link
                to={t.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm -outline-offset-2 ${
                  active ? 'bg-text font-semibold text-bg' : 'font-medium text-text-secondary hover:bg-subtle hover:text-text'
                }`}
              >
                {t.label}
                {t.count !== undefined && <span className="tabular-nums">{t.count}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
