import { Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { FRAME } from '../../components/frame/frame'
import { SiteFrame } from '../../components/frame/SiteFrame'
import { FIELD } from '../../components/ui/Input'
import { GROUPS, searchGuides } from '../../lib/helpGuides'
import { usePageMeta } from '../../lib/pageMeta'

/** The help centre: one search box and every guide. The search is in the address, so an answer can be shared. */
export function HelpPage() {
  usePageMeta({ title: 'Help | ZYRO', description: 'Short guides for running a shop on ZYRO: opening it, products, payments, delivery, returns, your team and your plan.' })
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const found = searchGuides(q)
  const groups = GROUPS.map((name) => ({ name, guides: found.filter((g) => g.group === name) })).filter((g) => g.guides.length > 0)

  return (
    <SiteFrame>
      <div className={`${FRAME} pb-24 pt-10 lg:pt-14`}>
        <h1 className="title title-plain">How can we help?</h1>
        <form role="search" onSubmit={(e) => e.preventDefault()} className="relative mt-8 max-w-2xl">
          <label htmlFor="help-search" className="sr-only">Search the guides</label>
          <Search aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-text-muted" strokeWidth={1.75} />
          <input
            id="help-search"
            type="search"
            autoComplete="off"
            maxLength={80}
            defaultValue={q}
            onChange={(e) => setParams(e.target.value.trim() ? { q: e.target.value } : {}, { replace: true, preventScrollReset: true })}
            placeholder="Refund, delivery, domain"
            className={`h-14 w-full ${FIELD} rounded-full border-border-input pl-13 pr-5 text-base`}
          />
        </form>
        <p role="status" className="sr-only">{q && `${found.length} ${found.length === 1 ? 'guide' : 'guides'}`}</p>

        {groups.map((group) => (
          <section key={group.name} aria-label={group.name} className="mt-14 grid gap-x-16 gap-y-3 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <h2 className="font-serif text-4xl leading-none tracking-tight">{group.name}</h2>
            <ul role="list" className="border-t border-border">
              {group.guides.map((g) => (
                <li key={g.slug} className="border-b border-border">
                  <Link to={`/help/${g.slug}`} className="flex min-h-14 items-center py-3 text-lg font-semibold -outline-offset-2 underline-offset-4 hover:underline">
                    {g.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {found.length === 0 && <p className="mt-12 text-lg">No guide has those words. Try fewer, or ask us.</p>}

        <p className="mt-14 text-text-secondary">
          Did not find it? <Link to="/contact" className="font-semibold text-text underline underline-offset-4">Write to us</Link>
        </p>
      </div>
    </SiteFrame>
  )
}
