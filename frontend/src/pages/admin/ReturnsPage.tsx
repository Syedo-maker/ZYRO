import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { FilterTabs } from '../../components/page/FilterTabs'
import { PageHeader } from '../../components/page/PageHeader'
import { buttonStyles } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { returnsApi } from '../../lib/customersApi'
import { errorMessage } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import { useListSearch } from '../../lib/useListSearch'
import type { ReturnStatus } from '../../types/commerce'
import type { ReturnRow } from '../../types/customers'
import { NeedsPermission } from './NeedsPermission'
import { ReturnRequestCard } from './order/ReturnRequestCard'

const PAGE_SIZE = 20
const TABS: { key: ReturnStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'requested', label: 'To answer' },
  { key: 'approved', label: 'Waiting for items' },
  { key: 'closed', label: 'Refunded' },
  { key: 'declined', label: 'Declined' },
]

function Returns() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { params, page, hrefFor } = useListSearch()
  const status = TABS.find((t) => t.key === params.get('status'))?.key ?? 'all'
  const [list, setList] = useState<{ rows: ReturnRow[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    returnsApi
      .list(storeId, { status: status === 'all' ? undefined : status, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ rows: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your returns.')))
    return () => {
      current = false
    }
  }, [storeId, status, page, attempt])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No store found for this account yet.</p>
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Returns" />
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs label="Return status" current={status} tabs={TABS.map((t) => ({ ...t, to: hrefFor({ status: t.key === 'all' ? '' : t.key }) }))} />
        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : !list ? (
          <div className="flex justify-center py-12"><Spinner label="Loading returns" /></div>
        ) : list.rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">
            {status === 'all' ? 'No returns yet. Customers ask for one on their order tracking page.' : 'No returns here.'}
          </p>
        ) : (
          <ul role="list" className="divide-y divide-border">
            {list.rows.map((r) => (
              <li key={r.id} className="p-5">
                <ReturnRequestCard
                  request={r}
                  storeId={storeId}
                  heading={
                    <Link to={`/admin/orders/${r.orderId}`} className="font-semibold underline underline-offset-4 hover:no-underline">
                      Order #{r.orderNumber}{r.customerName ? `, ${r.customerName}` : ''}
                    </Link>
                  }
                  onDecided={() => setAttempt((n) => n + 1)}
                  refund={can(activeStore, 'refunds') && <Link to={`/admin/orders/${r.orderId}?refund=${r.id}`} className={buttonStyles({ size: 'sm' })}>Refund items</Link>}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {list && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </div>
  )
}

export function ReturnsPage() {
  return (
    <NeedsPermission permission="orders_write" title="Returns" what="Returns need the Orders permission">
      <Returns />
    </NeedsPermission>
  )
}
