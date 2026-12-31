import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { ShopBackLink } from '../../components/nav/ShopBackLink'
import { useShopBack } from '../../components/nav/useShopBack'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Pagination } from '../../components/Pagination'
import { ProductCard } from '../../components/storefront/ProductCard'
import { ProductGridSkeleton } from '../../components/storefront/ProductGridSkeleton'
import { errorMessage } from '../../lib/ordersApi'
import { catalogApi } from '../../lib/shopApi'
import { useAddToCart } from '../../lib/useAddToCart'
import type { Product, ShopCollection } from '../../types/api'
import type { SearchInterpretation } from '../../types/shop'
import { SearchNote } from './SearchNote'
import type { CategoryCount, ProductSort } from '../../types/shop'
import { usePageMeta } from '../../lib/pageMeta'

const PAGE_SIZE = 12

const SORT_LABELS: Record<ProductSort, string> = {
  relevance: 'Most relevant',
  newest: 'Newest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  title: 'Name: A to Z',
}

/** One choice of several, with how many products each has. */
function FilterList({ title, items, chosen, onChoose }: { title: string; items: { key: string; label: string; count: number }[]; chosen: string; onChoose: (key: string | null) => void }) {
  const id = useId()
  const style = (on: boolean) => `flex w-full justify-between gap-2 rounded-full px-3.5 py-2 text-left text-sm ${on ? 'bg-text font-semibold text-bg' : 'hover:bg-bg'}`
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-sm font-medium">{title}</h2>
      <ul className="flex flex-col gap-1">
        <li><button onClick={() => onChoose(null)} aria-pressed={!chosen} className={style(!chosen)}>All</button></li>
        {items.map((c) => (
          <li key={c.key}>
            <button onClick={() => onChoose(c.key)} aria-pressed={chosen === c.key} className={style(chosen === c.key)}>
              <span>{c.label}</span>
              <span className="tabular-nums">{c.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Browse and search. Everything the shopper chooses (search words, collection, category, price, in stock,
 * sort, page) lives in the address, so a result page can be bookmarked, shared and reached with
 * the back button.
 */
export function CatalogPage() {
  const store = useStore()
  // The breadcrumb's "Shop home" is this page's parent in the route map.
  const crumbHome = useShopBack()?.to ?? '/shop'
  const { categories } = useOutletContext<{ categories: CategoryCount[] }>()
  const [params, setParams] = useSearchParams()
  const { addingId, message, addToCart } = useAddToCart()
  const [result, setResult] = useState<{ products: Product[]; total: number; interpretation?: SearchInterpretation } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // True while a new page of results is loading; the previous results stay on screen (dimmed) instead of blanking.
  const [loading, setLoading] = useState(true)

  const q = params.get('q') ?? ''
  const exact = params.get('exact') === '1'
  const category = params.get('category') ?? ''
  const collectionId = params.get('collection') ?? ''
  const [collections, setCollections] = useState<ShopCollection[]>([])
  const collection = collections.find((c) => c.id === collectionId)
  const minPrice = params.get('minPrice') ?? ''
  const maxPrice = params.get('maxPrice') ?? ''
  const inStock = params.get('inStock') === 'true'
  const sort = (params.get('sort') as ProductSort | null) ?? (q || collectionId ? 'relevance' : 'newest')
  const page = Math.max(1, Number(params.get('page')) || 1)
  const filtered = Boolean(category || collectionId || minPrice || maxPrice || inStock)

  useEffect(() => {
    let cancelled = false
    catalogApi.collections(store.id).then((c) => !cancelled && setCollections(c)).catch(() => undefined) // browsing works without them
    return () => {
      cancelled = true
    }
  }, [store.id])

  const key = params.toString()
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    catalogApi
      .list(store.id, {
        q: q || undefined,
        category: category || undefined,
        collection: collectionId || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        inStock,
        sort,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        exact: exact || undefined,
      })
      .then((r) => !cancelled && setResult({ products: r.data, total: r.pagination.total, interpretation: r.interpretation }))
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // key stands for every parameter read above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id, key])

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k)
      else next.set(k, v)
    }
    if (!('page' in changes)) next.delete('page')
    setParams(next)
  }

  function applyPrice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    update({
      minPrice: String(data.get('minPrice') ?? '').trim() || null,
      maxPrice: String(data.get('maxPrice') ?? '').trim() || null,
      inStock: data.get('inStock') ? 'true' : null,
    })
  }

  const hrefForPage = useMemo(
    () => (p: number) => {
      const next = new URLSearchParams(params)
      if (p <= 1) next.delete('page')
      else next.set('page', String(p))
      return `/store/${store.id}/products?${next.toString()}`
    },
    [params, store.id]
  )

  const heading = q ? `Results for "${q}"` : collection?.title || category || 'All products'
  usePageMeta({
    title: `${q ? 'Search' : heading} | ${store.name}`,
    description: collection?.description || (category ? `${category} at ${store.name}.` : `Browse every product at ${store.name}.`),
    image: collection?.image ?? undefined,
  })
  const pageCount = result ? Math.ceil(result.total / PAGE_SIZE) : 0
  const sorts = (q || collectionId ? ['relevance', 'newest', 'price_asc', 'price_desc', 'title'] : ['newest', 'price_asc', 'price_desc', 'title']) as ProductSort[]

  return (
    <div className="flex flex-col gap-6">
      <ShopBackLink className="-mb-4" />
      {/* The way back: each step is a real link, tall enough for a thumb. */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-secondary">
        <Link to={crumbHome} className="inline-flex min-h-11 items-center font-semibold hover:text-text">
          Shop home
        </Link>
        <span aria-hidden="true"> / </span>
        <span>{q ? 'Search' : heading}</span>
      </nav>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="title">{heading}</h1>
          {collection?.description && !q && <p className="mt-3 max-w-prose whitespace-pre-line text-text-secondary">{collection.description}</p>}
          <p className="mt-1 text-sm text-text-secondary" role="status" aria-live="polite">
            {result ? `${result.total} ${result.total === 1 ? 'result' : 'results'}` : 'Loading...'}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="sort" className="text-sm font-medium text-text">
            Sort by
          </label>
          <select
            id="sort"
            value={sorts.includes(sort) ? sort : sorts[0]}
            onChange={(e) => update({ sort: e.target.value })}
            className="h-11 rounded-control border border-border-input bg-surface px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
          >
            {sorts.map((s) => (
              <option key={s} value={s}>
                {s === 'relevance' && !q ? 'Featured' : SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <details className="rounded-2xl border border-border bg-surface lg:w-60 lg:shrink-0 lg:[&>summary]:hidden" open={typeof window !== 'undefined' && window.innerWidth >= 1024}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Filters{filtered ? ' (active)' : ''}</summary>
          <div className="flex flex-col gap-6 px-4 pb-4 pt-1 lg:pt-4">
            {collections.length > 0 && (
              <FilterList title="Collection" items={collections.map((c) => ({ key: c.id, label: c.title, count: c.productCount }))} chosen={collectionId} onChoose={(id) => update({ collection: id })} />
            )}
            {categories.length > 0 && (
              <FilterList title="Category" items={categories.map((c) => ({ key: c.name, label: c.name, count: c.count }))} chosen={category} onChoose={(name) => update({ category: name })} />
            )}

            <form key={`${minPrice}|${maxPrice}|${inStock}`} onSubmit={applyPrice} className="flex flex-col gap-3" aria-label="Price and availability">
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-medium">Price ({store.currency})</legend>
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor="minPrice">
                    Minimum price
                  </label>
                  <input id="minPrice" name="minPrice" type="number" min="0" step="0.01" inputMode="decimal" placeholder="Min" defaultValue={minPrice} className="h-10 w-full rounded-control border border-border-input px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30" />
                  <span aria-hidden="true" className="text-sm text-text-secondary">to</span>
                  <label className="sr-only" htmlFor="maxPrice">
                    Maximum price
                  </label>
                  <input id="maxPrice" name="maxPrice" type="number" min="0" step="0.01" inputMode="decimal" placeholder="Max" defaultValue={maxPrice} className="h-10 w-full rounded-control border border-border-input px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30" />
                </div>
              </fieldset>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="inStock" defaultChecked={inStock} className="h-4 w-4 accent-brand-ink" />
                In stock only
              </label>
              <Button type="submit" variant="secondary" className="h-10">
                Apply
              </Button>
            </form>

            {(filtered || q) && (
              <Link to={`/store/${store.id}/products`} className="text-sm font-semibold text-brand-ink hover:text-brand-ink-hover">
                Clear search and filters
              </Link>
            )}
          </div>
        </details>

        <div className={`flex min-w-0 flex-1 flex-col gap-6 transition-opacity ${loading && result ? 'opacity-60' : ''}`} aria-busy={loading}>
          {message && <Alert tone={message.tone}>{message.text}</Alert>}
          {error && <Alert>{error}</Alert>}
          {result && <SearchNote interpretation={result.interpretation} query={q} storeId={store.id} />}
          {result === null && !error && <ProductGridSkeleton count={PAGE_SIZE} />}
          {result?.products.length === 0 && (
            <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
              <h2 className="font-display text-base font-bold">Nothing found</h2>
              <p className="mt-1 text-sm text-text-secondary">{q ? `No products match "${q}"` : 'No products match these filters'}. Try a shorter word or fewer filters.</p>
              <Link to={`/store/${store.id}/products`} className="mt-4 inline-block text-sm font-semibold text-brand-ink">
                Show all products
              </Link>
            </div>
          )}
          {result && result.products.length > 0 && (
            <section aria-labelledby="results-heading">
              {/*
               * The results need a heading of their own. Each product's title is an h3, and on a
               * phone the filter panel's h2 is inside a closed drawer, so without this the page
               * jumped straight from the h1 to an h3 and a screen reader user navigating by heading
               * lost a level. Not shown, because the h1 above already says what this list is.
               */}
              <h2 id="results-heading" className="sr-only">
                {result.total} {result.total === 1 ? 'product' : 'products'}
              </h2>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-8 xl:grid-cols-3">
                {result.products.map((p) => (
                  <ProductCard key={p.id} product={p} storeId={store.id} currency={store.currency} adding={addingId === p.id} onAdd={(x) => void addToCart(x)} />
                ))}
              </ul>
            </section>
          )}
          <Pagination page={page} pageCount={pageCount} hrefFor={hrefForPage} />
        </div>
      </div>
    </div>
  )
}
