import { useEffect, useState } from 'react'
import { smallPhoto } from '../../components/storefront/ProductPhoto'
import { Link } from 'react-router-dom'
import { ImageIcon } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Pagination } from '../../components/Pagination'
import { FilterTabs } from '../../components/page/FilterTabs'
import { PageHeader } from '../../components/page/PageHeader'
import { PriceTag } from '../../components/PriceTag'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonStyles } from '../../components/ui/Button'
import { FIELD } from '../../components/ui/Input'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { downloadFile } from '../../lib/download'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import { ownerCatalogApi } from '../../lib/productsApi'
import { storefrontApi } from '../../lib/storefrontApi'
import { useListSearch } from '../../lib/useListSearch'
import type { OwnerProduct, ProductStatus } from '../../types/api'
import { ProductsBulkBar } from './ProductsBulkBar'
import { QuickStock } from './StockStepper'

const PAGE_SIZE = 20
const TABS: { key: ProductStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'draft', label: 'Draft' },
  { key: 'archived', label: 'Archived' },
]

/** The store's products, on sale or not. A row opens the product; stock can be changed without opening it. */
export function ProductsPage() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { params, q, page, typed, setTyped, hrefFor } = useListSearch()
  const status = TABS.find((t) => t.key !== 'all' && t.key === params.get('status'))?.key as ProductStatus | undefined
  const [list, setList] = useState<{ products: OwnerProduct[]; total: number } | null>(null)
  const [counts, setCounts] = useState<Partial<Record<string, number>>>({})
  const [chosen, setChosen] = useState<string[]>([])
  const [exporting, setExporting] = useState(false)
  const toast = useToast()
  const [currency, setCurrency] = useState('USD')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setChosen([])
    ownerCatalogApi
      .list(storeId, { q, status, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })
      .then((r) => {
        if (!current) return
        setList({ products: r.data, total: r.pagination.total })
        setError(null)
      })
      .catch((e) => current && setError(errorMessage(e, 'Could not load your products.')))
    return () => {
      current = false
    }
  }, [storeId, q, status, page, attempt])

  useEffect(() => {
    if (!storeId) return
    let current = true
    Promise.all(TABS.map((t) => ownerCatalogApi.list(storeId, { q, status: t.key === 'all' ? undefined : t.key, limit: 1 })))
      .then((results) => current && setCounts(Object.fromEntries(TABS.map((t, i) => [t.key, results[i].pagination.total]))))
      .catch(() => undefined) // the tabs simply show no numbers
    return () => {
      current = false
    }
  }, [storeId, q, attempt])

  useEffect(() => {
    if (!storeId) return
    storefrontApi.getStore(storeId).then((s) => setCurrency(s.currency)).catch(() => undefined)
  }, [storeId])

  if (!activeStore) return <p className="text-text-secondary">No store found for this account yet.</p>
  // Staff without the Products permission see the list only: anything else would be refused by the server.
  const canEdit = can(activeStore, 'products_write')
  const picked = list?.products.filter((p) => chosen.includes(p.id)) ?? []
  const allPicked = Boolean(list?.products.length) && picked.length === list?.products.length

  async function exportCsv() {
    if (!storeId) return
    setExporting(true)
    try {
      await downloadFile(ownerCatalogApi.exportPath(storeId, status), 'products')
    } catch (e) {
      toast.error(errorMessage(e, 'Could not export your products.'))
    } finally {
      setExporting(false)
    }
  }
  const saveStock = (id: string, stock: number) => setList((l) => l && { ...l, products: l.products.map((p) => (p.id === id ? { ...p, stock } : p)) })

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Products">
        {canEdit && (
          <>
            <Button variant="secondary" loading={exporting} disabled={!list?.total} onClick={() => void exportCsv()}>Export</Button>
            <Link to="/admin/products/import" className={buttonStyles({ variant: 'secondary' })}>Import</Link>
            <Link to="/admin/products/new" state={{ fromList: true }} className={buttonStyles({ variant: picked.length > 0 ? 'secondary' : 'primary' })}>Add product</Link>
          </>
        )}
      </PageHeader>

      {!canEdit && <Alert tone="info">You can see products but not change them. Changing them needs the Products permission; ask the store owner.</Alert>}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <FilterTabs label="Product status" current={status ?? 'all'} tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key], to: hrefFor({ status: t.key === 'all' ? '' : t.key }) }))} />
        {picked.length > 0 ? (
          <ProductsBulkBar storeId={activeStore.id} currency={currency} products={picked} onDone={() => setAttempt((n) => n + 1)} onClear={() => setChosen([])} />
        ) : (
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
        )}

        {error ? (
          <div className="p-5">
            <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        ) : list === null ? (
          <div className="flex justify-center py-12"><Spinner label="Loading products" /></div>
        ) : list.products.length === 0 ? (
          <p className="px-5 py-12 text-center text-text-secondary">{q ? `No products match "${q}".` : status ? `No ${status} products.` : 'No products yet.'}</p>
        ) : (
          <table className="w-full text-left text-sm" aria-label="Products">
            <thead className="text-text-secondary">
              <tr>
                {canEdit && (
                  <th scope="col" className="w-12">
                    <label className="grid h-11 w-12 cursor-pointer place-items-center">
                      <span className="sr-only">Choose every product on this page</span>
                      <input type="checkbox" checked={allPicked} onChange={() => setChosen(allPicked ? [] : list.products.map((p) => p.id))} className="h-4 w-4 accent-brand-ink" />
                    </label>
                  </th>
                )}
                <th scope="col" className={`py-2.5 pr-3 font-medium ${canEdit ? '' : 'pl-4'}`}>Product</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Category</th>
                <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">Price</th>
                <th scope="col" className="py-2.5 pl-3 pr-4 font-medium">Stock</th>
              </tr>
            </thead>
            <tbody>
              {list.products.map((p) => (
                // The whole row opens the product; the stock control sits above that link.
                <tr key={p.id} className={`relative border-t border-border ${canEdit ? 'hover:bg-subtle' : ''}`}>
                  {canEdit && (
                    <td className="relative z-[1]">
                      <label className="grid h-14 w-12 cursor-pointer place-items-center">
                        <span className="sr-only">Choose {p.title}</span>
                        <input type="checkbox" checked={chosen.includes(p.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((id) => id !== p.id))} className="h-4 w-4 accent-brand-ink" />
                      </label>
                    </td>
                  )}
                  <td className={`w-full max-w-0 py-2.5 pr-3 ${canEdit ? '' : 'pl-4'}`}>
                    <div className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-subtle text-text-muted">
                        {p.images[0] ? <img src={smallPhoto(p.images[0])} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon aria-hidden="true" className="h-4 w-4" />}
                      </span>
                      <span className="flex min-w-0 flex-col">
                      {canEdit ? (
                        <Link
                          to={`/admin/products/${encodeURIComponent(p.id)}/edit`}
                          state={{ fromList: true }}
                          aria-label={`Edit ${p.title}`}
                          className="truncate font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                        >
                          {p.title}
                        </Link>
                      ) : (
                        <span className="truncate font-medium">{p.title}</span>
                      )}
                        <span className="text-text-secondary sm:hidden">{p.priceVaries && 'From '}{formatMoney(p.salePrice, currency)}</span>
                      </span>
                      {/* Only what is out of the ordinary, and not where the tab already says it. */}
                      {p.status !== 'active' && !status && <Badge tone="neutral">{p.status === 'draft' ? 'Draft' : 'Archived'}</Badge>}
                    </div>
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2.5 text-text-secondary lg:table-cell">{p.category}</td>
                  <td className="hidden whitespace-nowrap px-3 py-2.5 sm:table-cell"><PriceTag product={p} currency={currency} badge={false} /></td>
                  <td className="py-2.5 pl-3 pr-4">
                    <span className={`whitespace-nowrap tabular-nums ${canEdit && p.variants.length === 0 ? 'md:hidden' : ''} ${p.stock <= 0 ? 'text-danger' : ''}`}>
                      {p.stock}
                      {p.variants.length > 0 && <span className="hidden text-text-secondary sm:inline"> in {p.variants.length} variants</span>}
                    </span>
                    {canEdit && p.variants.length === 0 && (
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
