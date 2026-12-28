import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { LoadError } from '../../components/ui/RequestStates'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { brandStyle } from '../../lib/brandTheme'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { useTheme } from '../../context/themeContext'
import { directoryApi } from '../../lib/directoryApi'
import { errorMessage } from '../../lib/ordersApi'
import type { DirectoryStore } from '../../types/directory'
import { usePageMeta } from '../../lib/pageMeta'
import { useAuth } from '../../context/AuthContext'
import { AccountMenu } from '../../components/nav/AccountMenu'
import { backLabel, browsingHome, browsingMessage, canStartStore, homePath } from '../../lib/navigation'
import { HomeBar } from '../../components/nav/HomeBar'
import { BackLink } from '../../components/nav/BackLink'
import { Wordmark } from '../../components/ui/Wordmark'
import { FeedbackButton } from '../../components/feedback/FeedbackButton'

/**
 * The shopper's front page (Issue 2): every shop that has opted in and has a real catalogue.
 *
 * This is where multi-tenancy becomes visible to a shopper. There is no single shared catalogue:
 * each shop is its own tenant with its own products, prices, currency, delivery and basket. Picking
 * a shop here opens its storefront at /store/:storeId, and everything from that point on belongs to
 * that one shop. A basket does not follow the shopper from one shop to the next, for the same
 * reason a trolley does not move between two different shops on a high street.
 */
export function ShopDirectoryPage() {
  const { isLoading, isAuthenticated, user, stores: myStores, activeStore } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  // An owner, staff member or platform admin would only be sent home by sign-up, so they are not offered it.
  const offerNewStore = canStartStore(signedIn ? user : null, myStores)
  // A platform admin, owner or staff member gets a plain way back to their own home; a shopper is home here.
  const home = signedIn ? browsingHome(user, myStores, activeStore) : null
  usePageMeta({ title: 'Browse shops | ZYRO', description: 'Find small businesses selling online on ZYRO, and buy from them directly.' })
  const { theme } = useTheme()
  const [stores, setStores] = useState<DirectoryStore[] | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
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
    setStores(null)
    setLoadError(null)
    directoryApi
      .list({ q: submitted || undefined, category: category || undefined })
      .then((r) => !cancelled && setStores(r.stores))
      .catch((e) => !cancelled && setLoadError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [submitted, category, attempt])

  function search(e: FormEvent) {
    e.preventDefault()
    setSubmitted(query.trim())
  }

  return (
    <div className="min-h-screen bg-bg">
      {home && <HomeBar name="Your home" message={browsingMessage(user?.platformAdmin)} links={[{ to: home, label: backLabel(home) }]} inner="max-w-5xl px-4 lg:px-8" />}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 lg:px-8">
          {/* Signed in, the logo goes to the person's own home (dashboard, register or Platform). */}
          <Link to={signedIn ? homePath(user, myStores, activeStore) : '/'} aria-label={signedIn ? 'ZYRO, go to your home page' : 'ZYRO home'} className="text-xl">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-4">
            <ThemeToggle />
            {offerNewStore ? (
              <Link to="/register" className="text-sm font-semibold text-brand-ink hover:text-brand-ink-hover">
                Open your own store
              </Link>
            ) : null}
            {signedIn && <AccountMenu />}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 lg:px-8">
        {/* A visitor's way back to the landing page. A shopper is home here; everyone else has the bar above. */}
        {!isLoading && !isAuthenticated && <BackLink to="/" label="Back to the home page" className="-my-6" />}
        <section className="flex flex-col gap-4">
          <h1 className="font-display text-3xl font-bold">Shops on ZYRO</h1>
          <p className="max-w-xl text-sm text-text-secondary">
            Each shop has its own products and its own basket. Open one to browse and buy.
          </p>

          <form onSubmit={search} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1">
              <Input id="directory-search" label="Search shops" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Shop name" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="directory-category" className="text-sm font-medium">
                Category
              </label>
              <select
                id="directory-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-11 rounded-control border border-border-input bg-surface px-3 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30"
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">
              Search
            </Button>
          </form>
        </section>

        {/* A failed load is said as one, with Try again: never shown as an empty list (Prompt 9). */}
        {loadError && <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}

        {stores === null && !loadError && (
          <div className="flex justify-center py-12">
            <Spinner label="Loading shops" />
          </div>
        )}

        {stores !== null && stores.length === 0 && (
          <div role="status" className="rounded-2xl border border-border bg-surface px-6 py-12 text-center">
            {submitted || category ? (
              <>
                <h2 className="font-display text-lg font-semibold">No shops matched</h2>
                <p className="mt-2 text-sm text-text-secondary">Try a different name or category.</p>
              </>
            ) : (
              <>
                <h2 className="font-display text-lg font-semibold">No stores are listed yet</h2>
                <p className="mt-2 text-sm text-text-secondary">A shop appears here once its owner has added at least 1 product.</p>
                {offerNewStore && (
                  <Link to="/register" className="mt-4 inline-block text-sm font-semibold text-brand-ink underline underline-offset-4 hover:text-brand-ink-hover">
                    Open your own store
                  </Link>
                )}
              </>
            )}
          </div>
        )}

        {stores !== null && stores.length > 0 && (
          <ul role="list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stores.map((store) => (
              <li key={store.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-center gap-3">
                  {store.logoUrl ? (
                    <img src={store.logoUrl} alt="" className="h-10 w-10 rounded-control object-cover" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 items-center justify-center rounded-control bg-brand text-sm font-bold text-on-brand"
                      style={brandStyle(store.themeColor, theme)}
                    >
                      {store.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{store.name}</h2>
                    {store.category && <p className="truncate text-xs text-text-secondary">{store.category}</p>}
                  </div>
                  {store.demo && (
                    <span className="ml-auto shrink-0">
                      <Badge tone="neutral">Demo store</Badge>
                    </span>
                  )}
                  {store.newStore && !store.demo && (
                    <span className="ml-auto shrink-0">
                      <Badge tone="success">New store</Badge>
                    </span>
                  )}
                </div>
                {store.demo && <p className="text-sm text-text-secondary">A sample shop for trying ZYRO.</p>}

                {store.description && <p className="line-clamp-3 flex-1 text-sm text-text-secondary">{store.description}</p>}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-text-secondary">
                    {store.productCount} {store.productCount === 1 ? 'product' : 'products'}
                  </span>
                  <Link to={`/store/${store.id}`} className="text-sm font-semibold text-brand-ink hover:text-brand-ink-hover">
                    Visit shop
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      <footer className="mx-auto w-full max-w-5xl border-t border-border px-4 py-6 lg:px-8">
        <FeedbackButton tone="plain" />
      </footer>
    </div>
  )
}
