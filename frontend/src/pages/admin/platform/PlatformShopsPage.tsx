import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { Pagination } from '../../../components/Pagination'
import { FilterTabs } from '../../../components/page/FilterTabs'
import { PageHeader } from '../../../components/page/PageHeader'
import { Badge } from '../../../components/ui/Badge'
import { FIELD } from '../../../components/ui/Input'
import { LoadError } from '../../../components/ui/RequestStates'
import { Spinner } from '../../../components/ui/Spinner'
import { formatDate } from '../../../lib/format'
import { errorMessage } from '../../../lib/ordersApi'
import { HELP_LABELS, platformApi, type PlatformShopRow } from '../../../lib/platformApi'
import { useListSearch } from '../../../lib/useListSearch'
import { PlatformOnly } from './PlatformOnly'

const PAGE_SIZE = 20
const VIEWS = [
  { key: '', label: 'All' },
  { key: 'help', label: 'Need help' },
  { key: 'paid', label: 'Paid' },
  { key: 'paused', label: 'Paused' },
]

/** One word for how a shop is; why it needs help comes first. */
function Status({ shop }: { shop: PlatformShopRow }) {
  if (shop.paused) return <Badge tone="danger">Paused</Badge>
  if (shop.help.length > 0) return <Badge tone="warning">{HELP_LABELS[shop.help[0]]}</Badge>
  return shop.open ? <Badge tone="success">Open</Badge> : <Badge tone="neutral">Closed</Badge>
}

function Shops() {
  const { params, q, page, typed, setTyped, hrefFor } = useListSearch()
  const show = VIEWS.find((v) => v.key === params.get('show'))?.key ?? ''
  const [list, setList] = useState<{ rows: PlatformShopRow[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    platformApi
      .shops({ q, show, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ rows: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load the shops.')))
    return () => {
      current = false
    }
  }, [q, show, page, attempt])

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs label="Shops" current={show} tabs={VIEWS.map((v) => ({ ...v, to: hrefFor({ show: v.key }) }))} />
        <div className="border-b border-border p-3">
          <input type="search" aria-label="Search shops" placeholder="Shop, link, domain or owner's email" value={typed} onChange={(e) => setTyped(e.target.value)} className={`h-11 w-full border-border-input ${FIELD}`} />
        </div>
        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : !list ? (
          <div className="flex justify-center py-12"><Spinner label="Loading shops" /></div>
        ) : list.rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">{q ? 'No shops match.' : 'No shops here.'}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">Shop</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">Plan</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Since</th>
                <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Orders this month</th>
                <th scope="col" className="hidden w-10 sm:table-cell"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((s) => (
                <tr key={s.id} className="relative border-t border-border hover:bg-subtle has-[a:focus-visible]:bg-subtle">
                  <td className="max-w-[10rem] py-3.5 pl-4 pr-3 sm:max-w-[16rem]">
                    <Link
                      to={`/admin/platform/shops/${s.id}`}
                      state={{ list: params.toString() }}
                      className="block truncate font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                    >
                      {s.name}
                    </Link>
                    <span className="block truncate text-text-secondary">{s.slug}</span>
                  </td>
                  <td className="px-3 py-3.5"><Status shop={s} /></td>
                  <td className="hidden px-3 py-3.5 sm:table-cell">{s.plan}</td>
                  <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-secondary lg:table-cell">{formatDate(s.createdAt)}</td>
                  <td className="hidden px-3 py-3.5 text-right tabular-nums sm:table-cell">{s.ordersThisMonth}</td>
                  <td className="hidden pr-3 text-text-muted sm:table-cell"><ChevronRight aria-hidden="true" className="ml-auto h-4 w-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </>
  )
}

export function PlatformShopsPage() {
  return (
    <PlatformOnly>
      <div className="flex flex-col gap-5">
        <PageHeader title="Shops" />
        <Shops />
      </div>
    </PlatformOnly>
  )
}
