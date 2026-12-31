import { useEffect, useState } from 'react'
import { smallPhoto } from '../../components/storefront/ProductPhoto'
import { Link } from 'react-router-dom'
import { ChevronRight, ImageIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageHeader } from '../../components/page/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { buttonStyles } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { errorMessage } from '../../lib/ordersApi'
import { collectionsApi } from '../../lib/productsApi'
import type { OwnerCollection } from '../../types/api'
import { NeedsPermission } from './NeedsPermission'

function CollectionsContent() {
  const storeId = useAuth().activeStore!.id
  const [list, setList] = useState<OwnerCollection[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    collectionsApi
      .list(storeId)
      .then((l) => {
        if (!current) return
        setList(l)
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your collections.')))
    return () => {
      current = false
    }
  }, [storeId, attempt])

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Collections">
        <Link to="/admin/collections/new" className={buttonStyles()}>Create collection</Link>
      </PageHeader>
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {error ? (
          <div className="p-5"><LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading collections" /></div>
        ) : list.length === 0 ? (
          <p className="mx-auto max-w-md px-5 py-12 text-center text-text-secondary">Group products for your shop, such as &ldquo;Summer sale&rdquo; or &ldquo;Gifts under 1,000&rdquo;.</p>
        ) : (
          <ul role="list" className="divide-y divide-border text-sm">
            {list.map((c) => (
              <li key={c.id}>
                <Link to={`/admin/collections/${c.id}`} className="flex min-h-16 items-center gap-3 px-4 py-2.5 -outline-offset-2 hover:bg-subtle">
                  <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-subtle text-text-muted">
                    {c.image ? <img src={smallPhoto(c.image)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon aria-hidden="true" className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                  {!c.visible && <Badge tone="neutral">Hidden</Badge>}
                  <span className="shrink-0 tabular-nums text-text-secondary">{c.productCount} {c.productCount === 1 ? 'product' : 'products'}</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** Products grouped for shoppers, by hand or by rule. */
export function CollectionsPage() {
  return (
    <NeedsPermission permission="products_write" title="Collections" what="Collections need the Products permission">
      <CollectionsContent />
    </NeedsPermission>
  )
}
