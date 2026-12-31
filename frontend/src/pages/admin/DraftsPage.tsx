import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { PageHeader } from '../../components/page/PageHeader'
import { buttonStyles } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { draftsApi } from '../../lib/customersApi'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { useListSearch } from '../../lib/useListSearch'
import type { DraftOrder } from '../../types/customers'
import { NeedsPermission } from './NeedsPermission'

const PAGE_SIZE = 20

function Drafts() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { page, hrefFor } = useListSearch()
  const [list, setList] = useState<{ drafts: DraftOrder[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    draftsApi
      .list(storeId, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ drafts: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your drafts.')))
    return () => {
      current = false
    }
  }, [storeId, page, attempt])

  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Drafts">
        <Link to="/admin/orders/drafts/new" className={buttonStyles()}>Create order</Link>
      </PageHeader>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : !list ? (
          <div className="flex justify-center py-12"><Spinner label="Loading drafts" /></div>
        ) : list.drafts.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">No drafts. An order you start and save for later waits here.</p>
        ) : (
          <ul role="list">
            {list.drafts.map((d) => (
              <li key={d.id} className="border-t border-border first:border-0">
                <Link to={`/admin/orders/drafts/${d.id}`} className="flex min-h-16 items-center gap-4 px-5 text-sm -outline-offset-2 hover:bg-subtle">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.name ?? d.phone ?? d.email ?? 'No customer yet'}</span>
                    <span className="block text-text-secondary">{formatDate(d.updatedAt)}</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(d.total, d.currency)}</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {list && <Pagination page={page} pageCount={Math.ceil(list.total / PAGE_SIZE)} hrefFor={(p) => hrefFor({ page: p === 1 ? '' : String(p) })} />}
    </div>
  )
}

export function DraftsPage() {
  return (
    <NeedsPermission permission="orders_write" title="Drafts" what="Drafts need the Orders permission">
      <Drafts />
    </NeedsPermission>
  )
}
