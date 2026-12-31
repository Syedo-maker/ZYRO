import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CustomerDialog } from '../../components/CustomerDialog'
import { Pagination } from '../../components/Pagination'
import { PageHeader } from '../../components/page/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { customersApi } from '../../lib/customersApi'
import { downloadFile } from '../../lib/download'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage, queryString } from '../../lib/ordersApi'
import { useListSearch } from '../../lib/useListSearch'
import type { CustomerRow, CustomerSort } from '../../types/customers'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 20
const SORTS: { key: CustomerSort; label: string }[] = [
  { key: 'last_order', label: 'Latest order' },
  { key: 'spent', label: 'Most spent' },
  { key: 'orders', label: 'Most orders' },
  { key: 'newest', label: 'Newest' },
]
const SELECT = `h-11 border-border-input ${FIELD}`

function Customers() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const navigate = useNavigate()
  const toast = useToast()
  const { params, q, page, typed, setTyped, set, hrefFor } = useListSearch()
  const sort = SORTS.find((s) => s.key === params.get('sort'))?.key ?? 'last_order'
  const tag = params.get('tag') ?? ''
  const [list, setList] = useState<{ rows: CustomerRow[]; total: number; currency: string } | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    customersApi
      .list(storeId, { q, tag, sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ rows: r.data, total: r.pagination.total, currency: r.currency })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your customers.')))
    return () => {
      current = false
    }
  }, [storeId, q, tag, sort, page, attempt])

  useEffect(() => {
    if (storeId) customersApi.tags(storeId).then((r) => setTags(r.tags)).catch(() => undefined) // the tag filter is simply not shown
  }, [storeId])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No store found for this account yet.</p>

  async function exportCsv() {
    setExporting(true)
    try {
      await downloadFile(`/stores/${storeId}/customers/export${queryString({ q, tag, sort })}`, 'customers')
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export your customers.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Customers">
        <Button variant="secondary" loading={exporting} disabled={!list?.total} onClick={() => void exportCsv()}>Export</Button>
        <Button onClick={() => setAdding(true)}>Add customer</Button>
      </PageHeader>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row">
          <input type="search" aria-label="Search customers" placeholder="Name, phone or email" value={typed} onChange={(e) => setTyped(e.target.value)} className={`h-11 min-w-0 shrink-0 border-border-input sm:flex-1 ${FIELD}`} />
          {(tags.length > 0 || tag) && (
            <select aria-label="Tag" value={tag} onChange={(e) => set({ tag: e.target.value })} className={`${SELECT} sm:max-w-48`}>
              <option value="">Any tag</option>
              {[...new Set([...(tag ? [tag] : []), ...tags])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select aria-label="Sort by" value={sort} onChange={(e) => set({ sort: e.target.value === 'last_order' ? '' : e.target.value })} className={SELECT}>
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>

        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : !list ? (
          <div className="flex justify-center py-12"><Spinner label="Loading customers" /></div>
        ) : list.rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">{q || tag ? 'No customers match.' : 'No customers yet. They appear here after their first order.'}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">Customer</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">Contact</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Latest order</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Orders</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Spent</th>
                <th scope="col" className="hidden w-10 sm:table-cell"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((c) => (
                <tr key={c.id} className="relative border-t border-border hover:bg-subtle has-[a:focus-visible]:bg-subtle">
                  <td className="max-w-[10rem] py-3.5 pl-4 pr-3 sm:max-w-[16rem]">
                    <Link
                      to={`/admin/customers/${c.id}`}
                      state={{ list: params.toString() }}
                      className="block truncate font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                    >
                      {c.name ?? c.phone ?? c.email}
                    </Link>
                    {c.tags.length > 0 && <span className="mt-1 flex gap-1 overflow-hidden">{c.tags.slice(0, 2).map((t) => <Badge key={t} tone="neutral">{t}</Badge>)}</span>}
                  </td>
                  <td className="hidden max-w-[16rem] truncate px-3 py-3.5 text-text-secondary md:table-cell">{c.phone ?? c.email}</td>
                  <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-secondary lg:table-cell">{c.lastOrderAt ? formatDate(c.lastOrderAt) : 'None'}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{c.orders}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right font-medium tabular-nums">{formatMoney(c.spent, list.currency)}</td>
                  <td className="hidden pr-3 text-text-muted sm:table-cell"><ChevronRight aria-hidden="true" className="ml-auto h-4 w-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
      {adding && <CustomerDialog storeId={storeId} onClose={() => setAdding(false)} onSaved={(c) => navigate(`/admin/customers/${c.id}`)} />}
    </div>
  )
}

export function CustomersPage() {
  return (
    <NeedsPermission permission="orders_write" title="Customers" what="Customers need the Orders permission">
      <Customers />
    </NeedsPermission>
  )
}
