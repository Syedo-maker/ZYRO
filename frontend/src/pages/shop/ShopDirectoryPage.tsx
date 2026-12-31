import { useEffect, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { FRAME } from '../../components/frame/frame'
import { SiteFrame } from '../../components/frame/SiteFrame'
import { ShopCard } from '../../components/storefront/ShopCard'
import { Button, buttonStyles } from '../../components/ui/Button'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { directoryApi } from '../../lib/directoryApi'
import { canStartStore } from '../../lib/navigation'
import { errorMessage } from '../../lib/ordersApi'
import { usePageMeta } from '../../lib/pageMeta'
import type { DirectoryStore } from '../../types/directory'

/**
 * The shopper's front page: every shop that has opted in and has something to sell, shown by what it sells.
 * Each shop is its own business with its own products, prices, delivery and cart; picking one opens it at
 * /store/<name>. The search and the category are in the address, so a view can be shared and returned to.
 */
export function ShopDirectoryPage() {
  const { isLoading, isAuthenticated, user, stores: myStores } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  usePageMeta({ title: 'Browse shops | ZYRO', description: 'Find small businesses selling online on ZYRO, and buy from them directly.' })
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const [shops, setShops] = useState<DirectoryStore[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [categories, setCategories] = useState<string[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  // Try again after a failed load: the same search, asked again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    directoryApi
      .categories()
      .then((r) => setCategories(r.categories))
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    directoryApi
      .list({ q: q || undefined, category: category || undefined })
      .then((r) => !cancelled && (setShops(r.stores), setTotal(r.total)))
      .catch((e) => !cancelled && (setShops(null), setLoadError(errorMessage(e))))
    return () => {
      cancelled = true
    }
  }, [q, category, attempt])

  async function showMore() {
    setLoadingMore(true)
    try {
      const r = await directoryApi.list({ q: q || undefined, category: category || undefined, offset: shops?.length ?? 0 })
      // A shop listed or closed in between moves the pages by one: never the same shop twice, and a page with
      // nothing new is the end.
      const fresh = r.stores.filter((s) => !shops?.some((c) => c.id === s.id))
      setShops([...(shops ?? []), ...fresh])
      setTotal(fresh.length > 0 ? r.total : (shops?.length ?? 0))
    } catch (e) {
      setLoadError(errorMessage(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const view = (next: { q: string; category: string }) => Object.fromEntries(Object.entries(next).filter(([, v]) => v))
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setParams(view({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim(), category }))
  }
  const chip = (on: boolean) => `inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold ${on ? 'bg-text text-bg' : 'border border-border bg-surface text-text-secondary hover:bg-subtle hover:text-text'}`

  return (
    <SiteFrame>
      <div className={`${FRAME} flex flex-col pb-20 pt-10 lg:pt-14`}>
        <div className="grid items-end gap-6 lg:grid-cols-[1fr_minmax(0,28rem)]">
          <h1 className="title">Shops on ZYRO</h1>
          <form role="search" key={q} onSubmit={search} className="flex">
            <label htmlFor="directory-search" className="sr-only">Search shops</label>
            <input
              id="directory-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search shops"
              className="h-12 w-full min-w-0 rounded-l-full border border-r-0 border-border-input bg-surface px-5 text-base outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
            />
            <button type="submit" aria-label="Search" className="grid h-12 w-14 shrink-0 place-items-center rounded-r-full bg-brand text-on-brand hover:bg-brand-hover">
              <Search aria-hidden="true" className="h-5 w-5" strokeWidth={2.25} />
            </button>
          </form>
        </div>

        {categories.length > 1 && (
          <nav aria-label="Categories" className="-mx-4 mt-6 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
            <ul role="list" className="flex gap-2">
              {['', ...categories].map((c) => (
                <li key={c}>
                  <Link to={{ search: new URLSearchParams(view({ q, category: c })).toString() }} aria-current={c === category ? 'page' : undefined} className={chip(c === category)}>
                    {c || 'All'}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="mt-8">
          {/* A failed load is said as one, with Try again: never shown as an empty list. */}
          {loadError && <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}

          {shops === null && !loadError && (
            <div className="flex justify-center py-12">
              <Spinner label="Loading shops" />
            </div>
          )}

          {shops?.length === 0 && (
            <div role="status" className="rounded-3xl border border-border bg-surface px-6 py-16 text-center">
              {q || category ? (
                <>
                  <h2 className="font-serif text-4xl leading-none tracking-tight">No shops matched</h2>
                  <Link to="/shop" className={buttonStyles({ variant: 'secondary', className: 'mt-6' })}>Show all shops</Link>
                </>
              ) : (
                <>
                  <h2 className="font-serif text-4xl leading-none tracking-tight">No shops are listed yet</h2>
                  <p className="mt-3 text-sm text-text-secondary">A shop appears here once it has a product and is open.</p>
                  {canStartStore(signedIn ? user : null, myStores) && <Link to="/register" className={buttonStyles({ className: 'mt-6' })}>Start free</Link>}
                </>
              )}
            </div>
          )}

          {shops !== null && shops.length > 0 && (
            <ul role="list" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => <ShopCard key={shop.id} shop={shop} />)}
            </ul>
          )}
          {shops !== null && shops.length > 0 && shops.length < total && !loadError && (
            <div className="mt-10 flex justify-center">
              <Button variant="secondary" loading={loadingMore} onClick={() => void showMore()}>Show more shops</Button>
            </div>
          )}
        </div>
      </div>
    </SiteFrame>
  )
}
