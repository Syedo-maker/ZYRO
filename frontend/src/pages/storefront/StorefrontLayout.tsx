import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, Suspense } from 'react'
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CartProvider } from '../../context/CartContext'
import { useAuth } from '../../context/AuthContext'
import { StoreContext } from '../../context/StoreContext'
import { Spinner } from '../../components/ui/Spinner'
import { AssistantWidget } from '../../components/storefront/AssistantWidget'
import { useTheme } from '../../context/themeContext'
import { catalogApi } from '../../lib/shopApi'
import { brandStyle } from '../../lib/brandTheme'
import { readCachedTokens, themeStyle, writeCachedTokens } from '../../lib/storeTheme'
import { loadThemeFont } from '../../lib/themeFonts'
import { isStudioPreview, PREVIEW_READY, readPreviewMessage } from '../../lib/themePreview'
import type { PublishedTheme } from '../../lib/storeTheme'
import { storefrontApi } from '../../lib/storefrontApi'
import type { StoreProfile } from '../../types/commerce'
import type { CategoryCount } from '../../types/shop'
import { LoadError } from '../../components/ui/RequestStates'
import { ApiError } from '../../lib/apiClient'
import { errorMessage } from '../../lib/ordersApi'
import { appPath, ownDomain, setOwnDomain } from '../../lib/shopDomain'
import { ownStore } from '../../lib/navigation'
import { ClosedShop } from './ClosedShop'
import { FRAME } from '../../components/frame/frame'
import { MenuRow, ShopHeader } from '../../components/frame/ShopHeader'
import { ShopFooter } from '../../components/frame/ShopFooter'
import { SkipLink } from '../../components/frame/SiteFrame'
import { ZyroBar } from '../../components/frame/ZyroBar'
import { ShopWayBack, type TrailStep } from '../../components/nav/ShopWayBack'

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
      if (!/^\/store\//.test(appPath())) clearDocumentTheme(root)
    }
  }, [style])
}

/** What the frame gives its pages. */
export interface ShopOutlet {
  categories: CategoryCount[]
  /** Where this page belongs: shown beside the way back. */
  setTrail: (steps: TrailStep[]) => void
}

/**
 * Header, category navigation, search and footer shared by every storefront page under /store/:storeId.
 * That part of the address is the shop's short name. An older link, holding its id or a name it had before, still
 * opens the shop, and its address is changed to the name. A shop with its own domain is opened there.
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
  // Where the page on screen belongs in the shop, told by the page itself (only a product knows its category).
  const [trail, setTrailAt] = useState<{ path: string; steps: TrailStep[] }>({ path: '', steps: [] })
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
        if (!inPreview) {
          writeCachedTokens(s.slug, s.theme?.tokens ?? null)
          // public/theme-init.js knows a shop on its own domain only by the domain.
          const own = ownDomain()
          if (own) {
            writeCachedTokens(window.location.hostname, s.theme?.tokens ?? null)
            setOwnDomain({ ...own, slug: s.slug }) // renamed since the last visit
          }
        }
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

  const setTrail = useCallback((steps: TrailStep[]) => setTrailAt({ path: appPath(), steps }), [])

  const shopId = store?.id
  useEffect(() => {
    if (!shopId) return
    let cancelled = false
    catalogApi.categories(shopId).then((c) => !cancelled && setCategories(c)).catch(() => undefined) // the shop works without its menu
    return () => {
      cancelled = true
    }
  }, [shopId])

  const old = Boolean(store && !inPreview && storeId !== store.slug)
  useEffect(() => {
    if (old) navigate({ pathname: location.pathname.replace(`/store/${storeId}`, `/store/${store!.slug}`), search: location.search, hash: location.hash }, { replace: true, state: location.state })
  }, [old, navigate, location, storeId, store])

  // Its team stays: they are logged in here, not there.
  const elsewhere = store?.domain && !inPreview && !ownDomain() && !checkingSession && !ownStore(stores, store.id) ? `https://${store.domain}` : null
  useEffect(() => {
    if (elsewhere) window.location.replace(`${elsewhere}${location.pathname.replace(/^\/store\/[^/]+/, '')}${location.search}${location.hash}`)
  }, [elsewhere, location])

  const published = previewTheme ?? store?.theme ?? null
  const shownStore = useMemo(() => (store && previewTheme ? { ...store, theme: previewTheme } : store), [store, previewTheme])
  const themedStyle = useMemo(() => (published ? themeStyle(published.tokens) : undefined), [published])
  const rootStyle = store ? (themedStyle ?? brandStyle(store.themeColor, theme)) : cachedStyle
  useDocumentTheme(store ? themedStyle : cachedStyle)

  if (notFound) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="title">Shop not found</h1>
        <p className="mt-2 text-sm text-text-secondary">Check the link you were given and try again.</p>
      </main>
    )
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-md px-4 py-24">
        <h1 className="title mb-4">This shop did not load</h1>
        <LoadError message={loadError} onRetry={() => setAttempt((n) => n + 1)} />
      </main>
    )
  }

  const closed = store?.open === false
  // Its team sees the shop as it will be; anyone else only what is about orders already placed.
  const shut = closed && !inPreview && !ownStore(stores, store.id) && !/^\/store\/[^/]+\/(account|policies|checkout\/(success|placed))/.test(location.pathname)

  if (!store || old || elsewhere || ((shut || store.domain) && checkingSession)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-text" style={rootStyle}>
        <Spinner label="Loading shop" />
      </div>
    )
  }

  // Checkout has one job, so its frame offers nothing else.
  const quiet = /\/checkout\/?$/.test(location.pathname)

  if (shut) return <ClosedShop store={store} style={rootStyle} />

  return (
    <StoreContext.Provider value={shownStore ?? store}>
      <CartProvider storeId={store.id}>
        {/* The shop wears its merchant's colour from here down (lib/brandTheme.ts); the platform keeps ZYRO's. */}
        {/* A published store theme (lib/storeTheme.ts) when there is one: the shop's own colours, fonts
            and shapes, through the same tokens. */}
        <div className="flex min-h-screen flex-col bg-bg text-text" style={rootStyle}>
          <SkipLink />
          {(!quiet || ownStore(stores, store.id)) && <ZyroBar storeId={store.id} closed={closed} />}
          <ShopHeader logoUrl={published?.theme.logoUrl ?? store.logoUrl ?? null} categories={categories} quiet={quiet} />
          {!quiet && <MenuRow categories={categories} />}
          <main id="main" className={`${FRAME} flex-1 py-6 lg:py-8`}>
            <ShopWayBack trail={trail.path === location.pathname ? trail.steps : []} />
            {/* Only the page area waits while a page's code loads, so the header, menu and footer stay put. */}
            <Suspense fallback={<div className="flex justify-center py-16"><Spinner label="Loading" /></div>}>
              <Outlet context={{ categories, setTrail } satisfies ShopOutlet} />
            </Suspense>
          </main>
          <ShopFooter store={store} categories={categories} look={quiet ? 'minimal' : (published?.theme.footerStyle ?? 'simple')} />
          {!quiet && <AssistantWidget />}
        </div>
      </CartProvider>
    </StoreContext.Provider>
  )
}
