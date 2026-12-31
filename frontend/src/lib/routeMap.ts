/**
 * The route map (December 2026): every page of the web app, the part of the app it belongs to, and its
 * way back. One table, shared by the code and the tests:
 *
 * - `adminParent` (lib/navigation.ts) reads the dashboard and Platform rows, so the "Back to ..." link
 *   above every dashboard page comes from here.
 * - `shopBack` gives the way back on a shop page: ShopBackLink, the product page's "Way back" row and
 *   the "Shop home" breadcrumbs all read it.
 * - `backLabel` is the one copy of the words for a home ("Back to dashboard" and so on).
 * - tests/routeMap.test.ts checks that every <Route> in App.tsx has exactly one row here, that every
 *   fixed parent is itself a page in the table, and that following parents always ends at a home page.
 * - e2e/route-map.e2e.mjs opens the pages and checks that the link on screen matches the row.
 *
 * These are routing hints only. They decide which link is shown, never what anyone may do: every
 * request is checked again on the server. Pure data and pure functions, no imports from React.
 */

export type Area = 'public' | 'sign-in' | 'legal' | 'dashboard' | 'platform' | 'register' | 'shop' | 'error'

/** How a page leads back. The words on the link are fixed per kind, so they read the same everywhere. */
export type WayBack =
  /** A home page, or a page that sends the person on at once: no way back is needed. */
  | { kind: 'none'; why: string }
  /** A fixed parent page. `:params` in `to` are filled from the address of the page. */
  | { kind: 'fixed'; to: string; label: string }
  /** "Back to the home page", to the landing page (sign-in pages). */
  | { kind: 'landing' }
  /** The person's own home: Platform, the dashboard, the register, or all shops (legal pages). */
  | { kind: 'own-home' }
  /** A dashboard page that is in the sidebar, where Home is too, so it shows no link. A Cashier's home is the
   *  register, which is not a dashboard page, so they get "Back to the register". */
  | { kind: 'store-home' }
  /** An unknown dashboard address: Platform under /admin/platform, else the store's home. */
  | { kind: 'dashboard-fallback' }
  /** An inner page of a shop: "Back to <shop name>", to the shop's home. */
  | { kind: 'shop' }
  /** The register's sections: the tab bar ("Register", "History", "Summary") is the way back. */
  | { kind: 'tabs' }
  /** The 404 page: the shop, the register, the person's home or the landing page (pages/ErrorPages.tsx). */
  | { kind: 'error-home' }

export interface RouteEntry {
  /** The full path, as React Router matches it. */
  path: string
  area: Area
  /** What the page is, in plain words. */
  title: string
  back: WayBack
  /** The way on, where a page has one besides its way back (the end of checkout). */
  next?: string
}

const PLATFORM = { kind: 'fixed', to: '/admin/platform', label: 'Back to Platform' } as const
const STORE = { kind: 'store-home' } as const
const SHOP = { kind: 'shop' } as const

export const ROUTE_MAP: readonly RouteEntry[] = [
  // ---- Public
  { path: '/', area: 'public', title: 'Landing page', back: { kind: 'none', why: 'the home page for visitors' } },
  { path: '/shop', area: 'public', title: 'All shops', back: { kind: 'none', why: 'home for shoppers; visitors get "Back to the home page", staff and admin the "Your home" bar' } },
  { path: '/s/:slug', area: 'public', title: 'Short shop link', back: { kind: 'none', why: 'opens the shop at once' } },
  { path: '/track/:token', area: 'public', title: 'Track an order', back: { kind: 'none', why: 'opened from an email or a message; the shop name leads to the shop' } },
  { path: '/dev/styleguide', area: 'public', title: 'Style guide (development only)', back: { kind: 'none', why: 'not in the production build' } },
  { path: '*', area: 'error', title: 'Page not found', back: { kind: 'error-home' } },

  // ---- Sign-in pages
  { path: '/login', area: 'sign-in', title: 'Log in', back: { kind: 'landing' } },
  { path: '/register', area: 'sign-in', title: 'Start your free shop', back: { kind: 'landing' } },
  { path: '/forgot-password', area: 'sign-in', title: 'Forgot password', back: { kind: 'landing' } },
  { path: '/reset-password', area: 'sign-in', title: 'Reset password', back: { kind: 'landing' } },
  { path: '/verify-email', area: 'sign-in', title: 'Confirm your email', back: { kind: 'landing' } },
  { path: '/platform-admin/recover', area: 'sign-in', title: 'Platform admin recovery', back: { kind: 'landing' } },
  { path: '/unsubscribe', area: 'sign-in', title: 'Unsubscribe', back: { kind: 'landing' } },
  { path: '/pos/login', area: 'sign-in', title: 'Register log in', back: { kind: 'landing' } },

  // ---- Legal pages
  { path: '/terms', area: 'legal', title: 'Terms of Service', back: { kind: 'own-home' } },
  { path: '/privacy', area: 'legal', title: 'Privacy Policy', back: { kind: 'own-home' } },
  { path: '/contact', area: 'legal', title: 'Contact', back: { kind: 'own-home' } },

  // ---- Store dashboard
  { path: '/admin', area: 'dashboard', title: 'Dashboard (opens Products)', back: { kind: 'none', why: 'opens Products at once' } },
  { path: '/admin/dashboard', area: 'dashboard', title: 'Home', back: STORE },
  { path: '/admin/products', area: 'dashboard', title: 'Products', back: STORE },
  { path: '/admin/products/new', area: 'dashboard', title: 'Add a product', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/products/:productId/edit', area: 'dashboard', title: 'Edit a product', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/products/import', area: 'dashboard', title: 'Import products', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/collections', area: 'dashboard', title: 'Collections', back: STORE },
  { path: '/admin/collections/new', area: 'dashboard', title: 'Add a collection', back: { kind: 'fixed', to: '/admin/collections', label: 'Back to collections' } },
  { path: '/admin/collections/:collectionId', area: 'dashboard', title: 'Collection', back: { kind: 'fixed', to: '/admin/collections', label: 'Back to collections' } },
  { path: '/admin/stock', area: 'dashboard', title: 'Stock', back: STORE },
  { path: '/admin/stock/history', area: 'dashboard', title: 'Stock history', back: { kind: 'fixed', to: '/admin/stock', label: 'Back to stock' } },
  { path: '/admin/stock/locations', area: 'dashboard', title: 'Locations', back: { kind: 'fixed', to: '/admin/stock', label: 'Back to stock' } },
  { path: '/admin/categories', area: 'dashboard', title: 'Categories', back: STORE },
  { path: '/admin/orders', area: 'dashboard', title: 'Orders', back: STORE },
  { path: '/admin/orders/drafts', area: 'dashboard', title: 'Drafts', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/drafts/new', area: 'dashboard', title: 'Create an order', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/drafts/:draftId', area: 'dashboard', title: 'Draft order', back: { kind: 'fixed', to: '/admin/orders/drafts', label: 'Back to drafts' } },
  { path: '/admin/orders/packing-slips', area: 'dashboard', title: 'Packing slips', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/:orderId', area: 'dashboard', title: 'One order', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/returns', area: 'dashboard', title: 'Returns', back: STORE },
  { path: '/admin/customers', area: 'dashboard', title: 'Customers', back: STORE },
  { path: '/admin/customers/:customerId', area: 'dashboard', title: 'One customer', back: { kind: 'fixed', to: '/admin/customers', label: 'Back to customers' } },
  { path: '/admin/shipping', area: 'dashboard', title: 'Shipping', back: STORE },
  { path: '/admin/reports', area: 'dashboard', title: 'Reports', back: STORE },
  { path: '/admin/trends', area: 'dashboard', title: 'Trends', back: STORE },
  { path: '/admin/marketing', area: 'dashboard', title: 'Marketing', back: STORE },
  { path: '/admin/reviews', area: 'dashboard', title: 'Reviews', back: STORE },
  { path: '/admin/team', area: 'dashboard', title: 'Team', back: STORE },
  { path: '/admin/billing', area: 'dashboard', title: 'Plan and billing', back: STORE },
  { path: '/admin/payments', area: 'dashboard', title: 'Payments', back: STORE },
  { path: '/admin/voice-notes', area: 'dashboard', title: 'Voice notes', back: STORE },
  { path: '/admin/account', area: 'dashboard', title: 'Your account', back: STORE },
  { path: '/admin/settings', area: 'dashboard', title: 'Settings', back: STORE },
  { path: '/admin/theme', area: 'dashboard', title: 'Theme Studio', back: STORE },
  { path: '/admin/upgrade', area: 'dashboard', title: 'Upgrade to Pro', back: { kind: 'fixed', to: '/admin/billing', label: 'Back to plan and billing' } },
  { path: '/admin/*', area: 'error', title: 'Dashboard page not found', back: { kind: 'dashboard-fallback' } },

  // ---- Platform (platform admin)
  { path: '/admin/platform', area: 'platform', title: 'Platform', back: { kind: 'none', why: 'the home page for a platform admin' } },
  { path: '/admin/platform/plan-requests', area: 'platform', title: 'Plan payments', back: PLATFORM },
  { path: '/admin/platform/plan-requests/review', area: 'platform', title: 'Review a plan payment from a link', back: { kind: 'fixed', to: '/admin/platform/plan-requests', label: 'Back to plan payments' } },
  { path: '/admin/platform/plan-requests/:id', area: 'platform', title: 'One plan payment', back: { kind: 'fixed', to: '/admin/platform/plan-requests', label: 'Back to plan payments' } },
  { path: '/admin/platform/feedback', area: 'platform', title: 'Feedback inbox', back: PLATFORM },
  { path: '/admin/platform/feedback/:id', area: 'platform', title: 'One feedback message', back: { kind: 'fixed', to: '/admin/platform/feedback', label: 'Back to Feedback inbox' } },
  { path: '/admin/platform/security', area: 'platform', title: 'Security', back: PLATFORM },

  // ---- Register (point of sale)
  { path: '/pos', area: 'register', title: 'Register (picks the store)', back: { kind: 'none', why: 'opens the register, or the till login when signed out' } },
  { path: '/pos/:storeId', area: 'register', title: 'Register', back: { kind: 'none', why: 'the home page for a Cashier' } },
  { path: '/pos/:storeId/history', area: 'register', title: 'Sales history', back: { kind: 'tabs' } },
  { path: '/pos/:storeId/summary', area: 'register', title: 'Daily summary', back: { kind: 'tabs' } },
  { path: '/pos/:storeId/*', area: 'error', title: 'Register page not found', back: { kind: 'error-home' } },

  // ---- A shop
  { path: '/store/:storeId', area: 'shop', title: 'Shop home', back: { kind: 'none', why: 'the shop home; "All shops" is in the header' } },
  { path: '/store/:storeId/products', area: 'shop', title: 'All products, a category or search', back: SHOP },
  { path: '/store/:storeId/products/:productId', area: 'shop', title: 'Product', back: SHOP },
  { path: '/store/:storeId/account', area: 'shop', title: 'Your orders', back: SHOP },
  { path: '/store/:storeId/account/login', area: 'shop', title: 'Shop sign-in', back: SHOP },
  { path: '/store/:storeId/account/register', area: 'shop', title: 'Shop sign-up', back: SHOP },
  { path: '/store/:storeId/account/orders/:orderId', area: 'shop', title: 'One order', back: { kind: 'fixed', to: '/store/:storeId/account', label: 'Back to your orders' } },
  { path: '/store/:storeId/cart', area: 'shop', title: 'Cart', back: SHOP },
  { path: '/store/:storeId/checkout', area: 'shop', title: 'Checkout', back: { kind: 'fixed', to: '/store/:storeId/cart', label: 'Back to cart' } },
  { path: '/store/:storeId/checkout/success', area: 'shop', title: 'Card payment result', back: SHOP, next: 'Continue shopping' },
  { path: '/store/:storeId/checkout/placed', area: 'shop', title: 'Order placed', back: SHOP, next: 'Keep shopping' },
  { path: '/store/:storeId/policies', area: 'shop', title: 'Shop policies', back: SHOP },
  { path: '/store/:storeId/*', area: 'error', title: 'Shop page not found', back: { kind: 'error-home' } },
]

function segments(path: string): string[] {
  return path.replace(/\/+$/, '').split('/').filter(Boolean)
}

/** How closely a pattern fits: fixed words beat `:params`, and both beat a `*` (the same order React Router uses). */
function score(pattern: string): number {
  return segments(pattern).reduce((n, s) => n + (s === '*' ? 1 : s.startsWith(':') ? 3 : 10), 0)
}

/** The params of `pattern` when it matches `pathname`, else null. */
export function matchPattern(pattern: string, pathname: string): Record<string, string> | null {
  const want = segments(pattern)
  const have = segments(pathname)
  const params: Record<string, string> = {}
  for (let i = 0; i < want.length; i++) {
    const w = want[i]
    if (w === '*') return have.length > i ? params : null
    if (i >= have.length) return null
    if (w.startsWith(':')) params[w.slice(1)] = decodeURIComponent(have[i])
    else if (w !== have[i]) return null
  }
  return have.length === want.length ? params : null
}

/** The row for an address, and the params it carries. The closest fit wins. */
export function findRoute(pathname: string): { entry: RouteEntry; params: Record<string, string> } | null {
  let best: { entry: RouteEntry; params: Record<string, string> } | null = null
  for (const entry of ROUTE_MAP) {
    const params = matchPattern(entry.path, pathname)
    if (params && (!best || score(entry.path) > score(best.entry.path))) best = { entry, params }
  }
  return best
}

/** Fills `:params` in a path from an address's params. */
export function fill(path: string, params: Record<string, string>): string {
  return path.replace(/:([A-Za-z]+)/g, (_, name: string) => encodeURIComponent(params[name] ?? `:${name}`))
}

/** "Back to ..." for a home page, in the words the person expects. The one copy (lib/navigation.ts re-exports it). */
export function backLabel(path: string): string {
  if (path === '/') return 'Back to the home page'
  if (path === '/shop') return 'Back to all shops'
  if (path === '/admin/platform') return 'Back to Platform'
  if (path.startsWith('/pos/')) return 'Back to the register'
  if (path === '/admin/products') return 'Back to products'
  return 'Back to dashboard'
}

/**
 * The "Back to ..." link above a dashboard or Platform page, from the table. `storeHome` is where the
 * person's store starts for them (the dashboard, or the register for a Cashier), or null with no store.
 * Null on a home page, which needs no way back.
 */
export function dashboardBack(pathname: string, storeHome: string | null): { to: string; label: string } | null {
  const found = findRoute(pathname)
  if (!found || !pathname.startsWith('/admin')) return null
  const p = pathname.replace(/\/+$/, '')
  const { back } = found.entry
  if (back.kind === 'fixed') return { to: fill(back.to, found.params), label: back.label }
  if (back.kind === 'dashboard-fallback' && p.startsWith('/admin/platform/')) return { to: PLATFORM.to, label: PLATFORM.label }
  if (back.kind === 'store-home' && storeHome?.startsWith('/admin')) return null
  if (back.kind === 'store-home' || back.kind === 'dashboard-fallback') {
    if (!storeHome || p === storeHome) return null
    return { to: storeHome, label: backLabel(storeHome) }
  }
  return null
}

/**
 * The "Back to ..." link on a shop page, from the table: the shop's home ("Back to <shop name>"), or
 * the row's fixed parent ("Back to cart", "Back to your orders"). Null on the shop home itself and
 * off the shop pages.
 */
export function shopBack(pathname: string, shopName: string): { to: string; label: string } | null {
  const found = findRoute(pathname)
  if (!found || found.entry.area !== 'shop') return null
  const { back } = found.entry
  if (back.kind === 'shop') return { to: fill('/store/:storeId', found.params), label: `Back to ${shopName}` }
  if (back.kind === 'fixed') return { to: fill(back.to, found.params), label: back.label }
  return null
}
