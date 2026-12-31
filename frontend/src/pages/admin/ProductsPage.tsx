import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ImageIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { PageHeader } from '../../components/page/PageHeader'
import { PriceTag } from '../../components/PriceTag'
import { Alert } from '../../components/ui/Alert'
import { buttonStyles } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { errorMessage } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import { productsApi } from '../../lib/productsApi'
import { storefrontApi } from '../../lib/storefrontApi'
import { useListSearch } from '../../lib/useListSearch'
import type { Product } from '../../types/api'
import { QuickStock } from './StockStepper'

const PAGE_SIZE = 20

/** The store's products. A row opens the product; stock can be changed without opening it. */
export function ProductsPage() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { q, page, typed, setTyped, hrefFor } = useListSearch()
  const [list, setList] = useState<{ products: Product[]; total: number } | null>(null)
  const [currency, setCurrency] = useState('USD')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    productsApi
      .list(storeId, { q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ products: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your products.')))
    return () => {
      current = false
    }
  }, [storeId, q, page, attempt])

  useEffect(() => {
    if (!storeId) return
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => undefined)
  }, [storeId])

  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  // Staff without the Products permission see the list only: anything else would be refused by the server.
  const canEdit = can(activeStore, 'products_write')
  const saveStock = (id: string, stock: number) => setList((l) => l && { ...l, products: l.products.map((p) => (p.id === id ? { ...p, stock } : p)) })

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Products">
        {canEdit && (
          <Link to="/admin/products/new" state={{ fromList: true }} className={buttonStyles()}>
            Add product
          </Link>
        )}
      </PageHeader>

      {!canEdit && <Alert tone="info">You can see products but not change them. Changing them needs the Products permission; ask the store owner.</Alert>}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="border-b border-border p-3">
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search products"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className={`h-11 w-full border-border-input ${FIELD}`}
          />
        </div>

        {error ? (
          <div className="p-5">
            <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading products" /></div>
        ) : list.products.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">{q ? `No products match "${q}".` : 'No products yet.'}</p>
        ) : (
          <table className="w-full text-left text-sm" aria-label="Products">
            <thead className="text-text-secondary">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-medium">Product</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Category</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Price</th>
                <th scope="col" className="py-2.5 pl-3 pr-4 font-medium">Stock</th>
              </tr>
            </thead>
            <tbody>
              {list.products.map((p) => (
                // The whole row opens the product; the stock control sits above that link.
                <tr key={p.id} className={`relative border-t border-border ${canEdit ? 'hover:bg-subtle' : ''}`}>
                  <td className="w-full max-w-0 py-2.5 pl-4 pr-3">
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-subtle text-text-muted">
                        {p.images[0] ? <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon aria-hidden="true" className="h-4 w-4" />}
                      </span>
                      {canEdit ? (
                        <Link
                          to={`/admin/products/${encodeURIComponent(p.id)}/edit`}
                          state={{ fromList: true }}
                          aria-label={`Edit ${p.title}`}
                          className="min-w-0 truncate font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                        >
                          {p.title}
                        </Link>
                      ) : (
                        <span className="min-w-0 truncate font-medium">{p.title}</span>
                      )}
                    </div>
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2.5 text-text-secondary lg:table-cell">{p.category}</td>
                  <td className="whitespace-nowrap px-3 py-2.5"><PriceTag product={p} currency={currency} badge={false} /></td>
                  <td className="py-2.5 pl-3 pr-4">
                    <span className={`tabular-nums ${canEdit ? 'md:hidden' : ''} ${p.stock <= 0 ? 'text-danger' : ''}`}>{p.stock}</span>
                    {canEdit && (
                      <div className="relative z-[1] hidden min-w-[13rem] md:block">
                        <QuickStock storeId={activeStore.id} productId={p.id} title={p.title} stock={p.stock} onSaved={(stock) => saveStock(p.id, stock)} />
                      </div>
                    )}
                  </td>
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
