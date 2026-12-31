import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { PageHeader } from '../../components/page/PageHeader'
import { buttonStyles } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { formatDateTime } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { can, MAY_STOCK } from '../../lib/permissions'
import { stockApi, stockChangeLabel, type StockChange } from '../../lib/stockApi'
import { useListSearch } from '../../lib/useListSearch'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 50
const nameOf = (c: StockChange) => (c.title === null ? 'Deleted product' : c.variantTitle ? `${c.title} (${c.variantTitle})` : c.title)

function HistoryContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore!.id
  const { params, page, hrefFor } = useListSearch()
  const variantId = params.get('variant') ?? ''
  const [list, setList] = useState<{ rows: StockChange[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    stockApi
      .history(storeId, { variantId, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ rows: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load the history.')))
    return () => {
      current = false
    }
  }, [storeId, variantId, page, attempt])

  const one = variantId && list?.rows[0] ? nameOf(list.rows[0]) : null
  const manyPlaces = new Set(list?.rows.map((r) => r.location)).size > 1
  const mayOrders = can(activeStore, 'orders_write')
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={one ? `History of ${one}` : 'Stock history'}>
        {variantId && <Link to="/admin/stock/history" className={buttonStyles({ variant: 'secondary' })}>Show everything</Link>}
      </PageHeader>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading the history" /></div>
        ) : list.rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">No changes yet. Every sale, return and change by hand is listed here.</p>
        ) : (
          <table className="w-full text-left text-sm" aria-label="Stock history">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="hidden py-2.5 pl-4 pr-3 font-medium md:table-cell">When</th>
                {!variantId && <th scope="col" className="py-2.5 pl-4 pr-3 font-medium md:pl-3">Product</th>}
                <th scope="col" className={`px-3 py-2.5 font-medium ${variantId ? 'max-md:pl-4' : 'hidden sm:table-cell'}`}>What happened</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Change</th>
                <th scope="col" className="py-2.5 pl-3 pr-4 text-right font-medium">Left</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((c) => {
                const what = (
                  <>
                    {stockChangeLabel(c)}
                    {c.order && <> in order {mayOrders ? <Link to={`/admin/orders/${c.order.id}`} className="font-medium underline underline-offset-4">#{c.order.number}</Link> : `#${c.order.number}`}</>}
                    {c.note && <span className="block break-words text-text-secondary">{c.note}</span>}
                    {(c.by || manyPlaces) && <span className="block text-text-secondary">{[c.by, manyPlaces ? c.location : null].filter(Boolean).join(', ')}</span>}
                  </>
                )
                return (
                  <tr key={c.id} className="border-t border-border align-top">
                    <td className="hidden whitespace-nowrap py-3 pl-4 pr-3 text-text-secondary md:table-cell">{formatDateTime(c.createdAt)}</td>
                    {!variantId && (
                      <td className="py-3 pl-4 pr-3 md:pl-3">
                        <Link to={hrefFor({ variant: c.variantId })} className="font-medium underline-offset-4 hover:underline">{nameOf(c)}</Link>
                        <span className="block sm:hidden">{what}</span>
                        <span className="block text-text-secondary md:hidden">{formatDateTime(c.createdAt)}</span>
                      </td>
                    )}
                    <td className={`px-3 py-3 ${variantId ? 'max-md:pl-4' : 'hidden sm:table-cell'}`}>
                      {what}
                      {variantId && <span className="block text-text-secondary md:hidden">{formatDateTime(c.createdAt)}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums">{c.change > 0 ? `+${c.change}` : c.change}</td>
                    <td className="py-3 pl-3 pr-4 text-right tabular-nums text-text-secondary">{c.after}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </div>
  )
}

/** Every change to the stock: sales, returns and what the team did, and who. */
export function StockHistoryPage() {
  return (
    <NeedsPermission permission={MAY_STOCK} title="Stock history" what="Stock needs the Inventory or Products permission">
      <HistoryContent />
    </NeedsPermission>
  )
}
