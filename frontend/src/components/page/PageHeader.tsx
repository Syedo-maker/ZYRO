import type { ReactNode } from 'react'

/** The top of every dashboard page: its name, and at most one main action. */
export function PageHeader({ title, badge, children }: { title: string; badge?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className={`title min-w-0 ${/[.?!]$/.test(title) ? 'title-plain' : ''}`}>{title}</h1>
        {badge}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/** One block on a page, never inside another. `brand` is the solid lime one: the thing that matters most, once per page. */
export function Panel({ title, action, children, className = '', brand = false }: { title: string; action?: ReactNode; children: ReactNode; className?: string; brand?: boolean }) {
  return (
    <section aria-label={title} className={`min-w-0 rounded-2xl p-5 ${brand ? 'brand-block' : 'border border-border bg-surface'} ${className}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
