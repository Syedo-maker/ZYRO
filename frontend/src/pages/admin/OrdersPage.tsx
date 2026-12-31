import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { OrderStatusBadge } from '../../components/OrderStatusBadge'
import { Pagination } from '../../components/Pagination'
import { FilterTabs } from '../../components/page/FilterTabs'
import { PageHeader } from '../../components/page/PageHeader'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { FIELD } from '../../components/ui/Input'
import { formatDate, formatMoney } from '../../lib/format'
import { MERCHANT_STATUS_META } from '../../lib/orderStatus'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import { useListSearch } from '../../lib/useListSearch'
import type { Order, OrderStatus, SalesChannel } from '../../types/commerce'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 20
const STATUSES = Object.keys(MERCHANT_STATUS_META) as OrderStatus[]
// What needs work first, then what is done.
const TABS: { key: OrderStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  ...(['paid', 'pending', 'fulfilled', 'completed', 'cancelled', 'refunded'] as const).map((key) => ({ key, label: MERCHANT_STATUS_META[key].label })),
]

const customerName = (o: Order) => o.customer?.name ?? o.shippingName ?? o.customer?.email ?? o.guestEmail ?? 'Guest'

function OrdersContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { params, q, page, typed, setTyped, set, hrefFor } = useListSearch()
  const status = STATUSES.find((s) => s === params.get('status'))
  const channel = (['online', 'pos'] as const).find((c) => c === params.get('channel'))
  const [list, setList] = useState<{ orders: Order[]; total: number } | null>(null)
  const [counts, setCounts] = useState<Partial<Record<string, number>>>({})
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    ordersApi
      .list(storeId, { status, channel, q: q || undefined, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ orders: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your orders.')))
    return () => {
      current = false
    }
  }, [storeId, status, channel, q, page, attempt])

  useEffect(() => {
    if (!storeId) return
    let current = true
    Promise.all(TABS.map((t) => ordersApi.list(storeId, { status: t.key === 'all' ? undefined : t.key, channel, q: q || undefined, limit: 1 })))
      .then((results) => current && setCounts(Object.fromEntries(TABS.map((t, i) => [t.key, results[i].pagination.total]))))
      .catch(() => undefined) // the tabs simply show no numbers
    return () => {
      current = false
    }
  }, [storeId, channel, q, attempt])

  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  const filtered = Boolean(status || channel || q)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Orders" />

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs
          label="Order status"
          current={status ?? 'all'}
          tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key], to: hrefFor({ status: t.key === 'all' ? '' : t.key }) }))}
        />
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row">
          <input
            type="search"
            aria-label="Search orders by number or email"
            placeholder="Search by order number or email"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className={`h-11 min-w-0 shrink-0 border-border-input sm:flex-1 ${FIELD}`}
          />
          <select
            aria-label="Sales channel"
            value={channel ?? ''}
            onChange={(e) => set({ channel: e.target.value as SalesChannel | '' })}
            className={`h-11 border-border-input ${FIELD}`}
          >
            <option value="">Online and in-store</option>
            <option value="online">Online</option>
            <option value="pos">In-store</option>
          </select>
        </div>

        {error ? (
          <div className="p-5">
            <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading orders" /></div>
        ) : list.orders.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">
            {filtered ? 'No orders match these filters.' : 'No orders yet. They appear here as customers buy.'}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">Order</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">Customer</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">Date</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Channel</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="w-10"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {list.orders.map((o) => (
                // The whole row is the link: its ::after covers the row, so there is one link to tab to.
                <tr key={o.id} className="relative border-t border-border hover:bg-subtle has-[a:focus-visible]:bg-subtle">
                  <td className="py-3.5 pl-4 pr-3">
                    <Link
                      to={`/admin/orders/${o.id}`}
                      state={{ list: params.toString() }}
                      className="font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                    >
                      #{o.orderNumber}
                    </Link>
                    <span className="block max-w-[9rem] truncate text-text-secondary sm:hidden">{customerName(o)}</span>
                  </td>
                  <td className="hidden max-w-[16rem] truncate px-3 py-3.5 sm:table-cell">{customerName(o)}</td>
                  <td className="hidden whitespace-nowrap px-3 py-3.5 text-text-secondary md:table-cell">{formatDate(o.createdAt)}</td>
                  <td className="hidden px-3 py-3.5 text-text-secondary lg:table-cell">{o.channel === 'pos' ? 'In-store' : 'Online'}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right font-medium tabular-nums">{formatMoney(o.total, o.currency)}</td>
                  <td className="px-3 py-3.5"><OrderStatusBadge status={o.status} merchant /></td>
                  <td className="pr-3 text-text-muted"><ChevronRight aria-hidden="true" className="ml-auto h-4 w-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {list && !error && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </div>
  )
}

/** Only for someone with orders_write; anyone else sees just the page's title and what is missing. */
export function OrdersPage() {
  return (
    <NeedsPermission permission="orders_write" title="Orders" what="Orders need the Orders permission">
      <OrdersContent />
    </NeedsPermission>
  )
}
