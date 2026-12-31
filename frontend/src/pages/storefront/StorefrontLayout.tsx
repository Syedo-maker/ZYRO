import { ShoppingBag } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, Suspense } from 'react'
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CartProvider, useCart } from '../../context/CartContext'
import { useAuth } from '../../context/AuthContext'
import { StoreContext, useStore } from '../../context/StoreContext'
import { Spinner } from '../../components/ui/Spinner'
import { SearchBox } from '../../components/storefront/SearchBox'
import { AssistantWidget } from '../../components/storefront/AssistantWidget'
import { useTheme } from '../../context/themeContext'
import { catalogApi } from '../../lib/shopApi'
import { brandStyle } from '../../lib/brandTheme'
import { readCachedTokens, themeStyle, writeCachedTokens, type StoreTheme } from '../../lib/storeTheme'
import { loadThemeFont } from '../../lib/themeFonts'
import { isStudioPreview, PREVIEW_READY, readPreviewMessage } from '../../lib/themePreview'
import type { PublishedTheme } from '../../lib/storeTheme'
import { storefrontApi } from '../../lib/storefrontApi'
import type { StoreProfile } from '../../types/commerce'
import type { CategoryCount } from '../../types/shop'
import { FeedbackButton } from '../../components/feedback/FeedbackButton'
import { LoadError } from '../../components/ui/RequestStates'
import { ApiError } from '../../lib/apiClient'
import { errorMessage } from '../../lib/ordersApi'
import { isDemoSlug } from '../../lib/demoStores'
import { AccountMenu } from '../../components/nav/AccountMenu'
import { backLabel, browsingMessage, ownStore, shopHome } from '../../lib/navigation'
import { ClosedShop } from './ClosedShop'
import { HomeBar } from '../../components/nav/HomeBar'

function CartLink() {
  const { slug } = useStore()
  const { itemCount } = useCart()
  return (
    <Link
      to={`/store/${slug}/cart`}
      aria-label={`Cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
      className="relative inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-semibold text-text hover:bg-bg"
    >
      <ShoppingBag aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
      Cart
      {itemCount > 0 && (
        <span className="min-w-5 rounded-full bg-brand px-1.5 py-0.5 text-center text-xs font-bold text-on-brand">{itemCount}</span>
      )}
    </Link>
  )
}

function AccountLink() {
  const { id: storeId, slug } = useStore()
  const { isAuthenticated, isLoading, user, stores } = useAuth()
  if (isLoading) return null
  // The owner or staff of this store is not one of its shoppers: their name opens the account menu
  // (dashboard, settings, sign out) instead of the shopper account page, which would ask them to sign in.
  // A platform admin gets the same menu (Platform, Feedback inbox, Security); "My account" stays in the footer.
  if (ownStore(stores, storeId) || user?.platformAdmin) return <AccountMenu />
  return isAuthenticated ? (
    <Link to={`/store/${slug}/account`} className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-text hover:bg-bg">
      {user?.name?.split(' ')[0] ?? 'Account'}
    </Link>
  ) : (
    <Link to={`/store/${slug}/account/login`} className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-text hover:bg-bg">
      Sign in
    </Link>
  )
}

/**
 * "Back to dashboard", only for the owner or staff of this exact store (Prompt 9, Issue 3), on every
 * page of it (home, products, cart, checkout). The check is against the signed-in user's own store
 * list from the server, so a visitor, a shopper, or the owner of another store never sees it, and the
 * dashboard checks every request again anyway. Hidden inside the Theme Studio preview. On another
 * store, a platform admin, owner or staff member gets "Back to Platform" or "Back to dashboard" instead.
 */
function BackToDashboard({ storeId, closed }: { storeId: string; closed: boolean }) {
  const { stores, activeStore, isLoading, user } = useAuth()
  if (isLoading || isStudioPreview()) return null
  const home = shopHome(user, stores, activeStore, storeId)
  if (ownStore(stores, storeId) && home) {
    const to = home
    return <HomeBar name="Your store" message={closed ? 'Your shop is closed. Only your team can see it.' : 'You are viewing your store as shoppers see it.'} links={[{ to, label: to.startsWith('/pos/') ? 'Back to the register' : 'Back to dashboard' }]} />
  }
  // Someone else's shop: a platform admin, or the owner or staff of another store, gets the way back
  // to the shop list (where they most likely came from) and to their own home. A visitor or a
  // shopper (whose home is the shop list) gets nothing: they have "All shops" in the header.
  return home ? <HomeBar name="Your home" message={browsingMessage(user?.platformAdmin)} links={[{ to: '/shop', label: backLabel('/shop') }, { to: home, label: backLabel(home) }]} /> : null
}

/** Category links: the one being browsed (from the address) is marked as the current page. */
function CategoryNav({ categories }: { categories: CategoryCount[] }) {
  const { slug } = useStore()
  const { pathname, search } = useLocation()
  const onCatalog = pathname === `/store/${slug}/products`
  const current = onCatalog ? new URLSearchParams(search).get('category') : null
  const isAll = onCatalog && !current && !new URLSearchParams(search).get('q')
  const link = (active: boolean) =>
    // 44px tall so each is easy to tap on a phone (it was about 29px).
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium ${active ? 'bg-text text-bg' : 'text-text-secondary hover:text-text'}`
  return (
    <nav aria-label="Categories" className="border-t border-border">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1 sm:px-10">
        <li>
          <Link to={`/store/${slug}/products`} aria-current={isAll ? 'page' : undefined} className={link(isAll)}>
            All products
          </Link>
        </li>
        {categories.slice(0, 8).map((c) => (
          <li key={c.name}>
            <Link
              to={`/store/${slug}/products?category=${encodeURIComponent(c.name)}`}
              aria-current={current === c.name ? 'page' : undefined}
              className={link(current === c.name)}
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Takes every design token off <html>: only a shop's theme puts them there (here, or public/theme-init.js). */
function clearDocumentTheme(root: HTMLElement) {
  const names: string[] = []
  for (let i = 0; i < root.style.length; i++) if (root.style[i].startsWith('--')) names.push(root.style[i])
  for (const n of names) root.style.removeProperty(n)
  // Back to the visitor's own Dark or Light, as public/theme-init.js set it.
  root.style.colorScheme = root.getAttribute('data-theme') ?? ''
}

/**
 * The shop's theme on <html> as well as on the shop's root, while the shop is on screen: toasts and
 * dialogs render outside the root, and the page behind an overscroll is <html>'s. Set before paint;
 * replaces whatever the before-paint script took from this browser's cache, and clears it when the
 * shop turns out to have no theme; taken off again when the shopper leaves for the platform.
 */
function useDocumentTheme(style: CSSProperties | undefined) {
  useLayoutEffect(() => {
    const root = document.documentElement
    clearDocumentTheme(root)
    if (!style) return
    const values = style as Record<string, string>
    for (const n of Object.keys(values).filter((k) => k.startsWith('--'))) root.style.setProperty(n, values[n])
    if (style.colorScheme) root.style.colorScheme = String(style.colorScheme)
    // Taken off only when the shopper has left the shop. React also runs this cleanup when it only
    // hides the shop for a moment (a page of the shop still downloading); stripping the colours then
    // flashed Zyro's. A change of theme needs no cleanup: the effect clears the old one first, above.
    return () => {
      if (!/^\/store\//.test(window.location.pathname)) clearDocumentTheme(root)
    }
  }, [style])
}

/** The footer the owner chose: simple (the default), detailed (with links and their about text) or minimal. */
function StoreFooter({ store, footer }: { store: { id: string; name: string; slug: string; description?: string | null; cardPayments?: boolean }; footer: StoreTheme['footerStyle'] }) {
  const legal = (
    <span className="flex flex-wrap gap-x-4">
      {/* Only when card payment is really offered: a cash-on-delivery-only shop must not claim it. */}
      {store.cardPayments && <span>Secure checkout by Stripe</span>}
      <Link to={`/store/${store.slug}/policies`} className="underline underline-offset-2 hover:text-text">Shop policies</Link>
      <Link to="/privacy" className="underline underline-offset-2 hover:text-text">Privacy</Link>
      <Link to="/terms" className="underline underline-offset-2 hover:text-text">Terms</Link>
      {/* Demo stores only: early testers tell Zyro what they think. A real merchant's shop stays the merchant's. */}
      {isDemoSlug(store.slug) && <FeedbackButton tone="footer" />}
    </span>
  )
  if (footer === 'minimal') {
    return (
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-text-muted sm:px-10">
          <span>{store.name}, powered by ZYRO</span>
          {legal}
        </div>
      </footer>
    )
  }
  if (footer === 'detailed') {
    return (
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:grid-cols-3 sm:px-10">
          <div className="flex flex-col gap-2">
            <span className="font-display text-base font-bold text-text">{store.name}</span>
            {store.description && <p className="text-text-secondary">{store.description}</p>}
          </div>
          <nav aria-label="Shop" className="flex flex-col gap-2 text-text-secondary">
            <Link to={`/store/${store.slug}/products`} className="hover:text-text">All products</Link>
            <Link to={`/store/${store.slug}/cart`} className="hover:text-text">Cart</Link>
            <Link to={`/store/${store.slug}/account`} className="hover:text-text">My account</Link>
            <Link to="/shop" className="hover:text-text">All shops</Link>
          </nav>
          <div className="flex flex-col gap-2 text-xs text-text-secondary">
            <span>Powered by ZYRO</span>
            {legal}
          </div>
        </div>
      </footer>
    )
  }
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-text-secondary sm:px-10">
        <span className="flex items-center gap-3">
          {store.name}, powered by ZYRO
        </span>
        {legal}
      </div>
    </footer>
  )
}

/**
 * Header, category navigation, search and footer shared by every storefront page under /store/:storeId.
 * That part of the address is the shop's short name. An older link holding its id still opens the shop,
 * and its address is changed to the name.
 */
export function StorefrontLayout() {
  const { theme } = useTheme()
  const { stores, isLoading: checkingSession } = useAuth()
  const { storeId = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const loaded = useRef<{ store: StoreProfile; attempt: number } | null>(null)
  const [store, setStore] = useState<StoreProfile | null>(null)
  const [categories, setCategories] = useState<CategoryCount[]>([])
  const [notFound, setNotFound] = useState(false)
  // A store that failed to load is not a store that does not exist: only the API's 404 says that.
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  // The colours this browser last saw this shop in, so the loading screen does not flash Zyro's.
  const [cachedStyle] = useState(() => {
    const tokens = readCachedTokens(storeId)
    return tokens ? themeStyle(tokens) : undefined
  })
  // Inside the owner's Theme Studio, the draft arrives by message from the Studio window
  // (lib/themePreview.ts); everywhere else this stays null and the published theme is used.
  const [inPreview] = useState(() => isStudioPreview())
  const [previewTheme, setPreviewTheme] = useState<PublishedTheme | null>(null)

  useEffect(() => {
    if (!inPreview) return
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return
      const next = readPreviewMessage(event.data)
      if (!next) return
      loadThemeFont(next.theme.font)
      setPreviewTheme(next)
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({ type: PREVIEW_READY, path: window.location.pathname }, window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [inPreview])

  useEffect(() => {
    // The same shop by its other address: nothing to load again.
    const had = loaded.current
    if (had && had.attempt === attempt && (storeId === had.store.id || storeId === had.store.slug)) return
    let cancelled = false
    loaded.current = null
    setStore(null)
    setCategories([])
    setNotFound(false)
    setLoadError(null)
    storefrontApi
      .getStore(storeId)
      .then((s) => {
        if (cancelled) return
        if (!inPreview) writeCachedTokens(s.slug, s.theme?.tokens ?? null)
        loaded.current = { store: s, attempt }
        loadThemeFont(s.theme?.theme.font)
        setStore(s)
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 404) setNotFound(true)
        else setLoadError(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [storeId, inPreview, attempt])

  const shopId = store?.id
  useEffect(() => {
    if (!shopId) return
    let cancelled = false
    catalogApi.categories(shopId).then((c) => !cancelled && setCategories(c)).catch(() => undefined) // the shop works without its menu
    return () => {
      cancelled = true
    }
  }, [shopId])

  const byId = Boolean(store && !inPreview && storeId === store.id && store.slug !== store.id)
  useEffect(() => {
    if (byId) navigate({ pathname: location.pathname.replace(`/store/${storeId}`, `/store/${store!.slug}`), search: location.search, hash: location.hash }, { replace: true, state: location.state })
  }, [byId, navigate, location, storeId, store])

  const published = previewTheme ?? store?.theme ?? null
  const shownStore = useMemo(() => (store && previewTheme ? { ...store, theme: previewTheme } : store), [store, previewTheme])
  const themedStyle = useMemo(() => (published ? themeStyle(published.tokens) : undefined), [published])
  const rootStyle = store ? (themedStyle ?? brandStyle(store.themeColor, theme)) : cachedStyle
  useDocumentTheme(store ? themedStyle : cachedStyle)

  if (notFound) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="title">Store not found</h1>
        <p className="mt-2 text-sm text-text-secondary">Check the link you were given and try again.</p>
      </main>
    )
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-md px-4 py-24">
        <h1 className="title mb-4">This store did not load</h1>
        <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
      </main>
    )
  }

  const closed = store?.open === false
  // Its team sees the shop as it will be; anyone else only what is about orders already placed.
  const shut = closed && !inPreview && !ownStore(stores, store.id) && !/^\/store\/[^/]+\/(account|policies|checkout\/(success|placed))/.test(location.pathname)

  if (!store || byId || (shut && checkingSession)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-text" style={rootStyle}>
        <Spinner label="Loading store" />
      </div>
    )
  }

  if (shut) return <ClosedShop store={store} style={rootStyle} />

  return (
    <StoreContext.Provider value={shownStore ?? store}>
      <CartProvider storeId={store.id}>
        {/* The shop wears its merchant's colour from here down (lib/brandTheme.ts); the platform keeps ZYRO's. */}
        {/* A published store theme (lib/storeTheme.ts) when there is one: the shop's own colours, fonts
            and shapes, through the same tokens. */}
        <div className="flex min-h-screen flex-col bg-bg text-text" style={rootStyle}>
          <BackToDashboard storeId={store.id} closed={closed} />
          <header className="border-b border-border bg-surface">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-10">
              <Link to={`/store/${store.slug}`} className="flex min-h-11 items-center gap-3 font-display text-2xl font-extrabold tracking-tight text-text">
                {(published?.theme.logoUrl ?? store.logoUrl) && (
                  <img src={published?.theme.logoUrl ?? store.logoUrl ?? undefined} alt="" className="h-9 w-9 rounded-md object-cover" />
                )}
                {store.name}
              </Link>
              <div className="order-last w-full sm:order-none sm:max-w-md sm:flex-1">
                <SearchBox />
              </div>
              <div className="ml-auto flex items-center gap-1">
                {/* Issue 2: the way back out of this shop. Each shop is its own tenant with its own
                    basket, so this leaves the shop rather than carrying anything across. */}
                <Link to="/shop" className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-text hover:bg-bg">
                  All shops
                </Link>
                <AccountLink />
                <CartLink />
              </div>
            </div>
            {categories.length > 0 && <CategoryNav categories={categories} />}
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-10">
            {/* Only the page area waits while a page's code loads, so the header, menu and sidebar stay put. */}
            <Suspense fallback={<div className="flex justify-center py-16"><Spinner label="Loading" /></div>}>
              <Outlet context={{ categories }} />
            </Suspense>
          </main>
          <StoreFooter store={store} footer={published?.theme.footerStyle ?? 'simple'} />
          <AssistantWidget />
        </div>
      </CartProvider>
    </StoreContext.Provider>
  )
}
