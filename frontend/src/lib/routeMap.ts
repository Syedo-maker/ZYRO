/**
 * The route map (December 2026): every page of the web app, the part of the app it belongs to, and its
 * way back. One table, shared by the code and the tests:
 *
 * - `adminParent` (lib/navigation.ts) reads the dashboard and Platform rows, so the "Back to ..." link
 *   above every dashboard page comes from here.
 * - `shopBack` gives the way back on a shop page: ShopWayBack, drawn once by the shop's frame, reads it.
 * - `backLabel` is the one copy of the words for a home ("Back to dashboard" and so on).
 * - tests/routeMap.test.ts checks that every <Route> in App.tsx has exactly one row here, that every
 *   fixed parent is itself a page in the table, and that following parents always ends at a home page.
 * - e2e/route-map.e2e.mjs opens the pages and checks that the link on screen matches the row.
 *
 * These are routing hints only. They decide which link is shown, never what anyone may do: every
 * request is checked again on the server. Pure data and pure functions, no imports from React.
 */

export type Area = 'public' | 'sign-in' | 'legal' | 'dashboard' | 'platform' | 'register' | 'shop' | 'error'

/** How a page leads back. A page has a back button only when its header does not already lead where one would. */
export type WayBack =
  /** No back button: `why` says what leads on instead (the logo, the header, the sidebar). */
  | { kind: 'none'; why: string }
  /** A fixed parent page. `:params` in `to` are filled from the address of the page. */
  | { kind: 'fixed'; to: string; label: string }
  /** A product: back to the list it was opened from, as it was. Opened from a link, it has none. */
  | { kind: 'list' }
  /** An unknown dashboard address: Platform under /admin/platform, else the shop's home. */
  | { kind: 'dashboard-fallback' }
  /** The register's sections: the tab bar is the way back. */
  | { kind: 'tabs' }
  /** The 404 page: one button, to the shop, the register, the person's home or the landing page (pages/ErrorPages.tsx). */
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
const SITE = { kind: 'none', why: 'the logo and the links in the header' } as const
const SIDEBAR = { kind: 'none', why: 'it is in the sidebar, where Home is too' } as const
const SHOP = { kind: 'none', why: 'the shop\'s name in the header is the shop\'s home' } as const

export const ROUTE_MAP: readonly RouteEntry[] = [
  // ---- Public
  { path: '/', area: 'public', title: 'Landing page', back: { kind: 'none', why: 'the home page for visitors' } },
  { path: '/shop', area: 'public', title: 'All shops', back: SITE },
  { path: '/s/:slug', area: 'public', title: 'Short shop link', back: { kind: 'none', why: 'opens the shop at once' } },
  { path: '/track/:token', area: 'public', title: 'Track an order', back: { kind: 'none', why: 'opened from an email or a message; the shop name leads to the shop' } },
  { path: '/dev/styleguide', area: 'public', title: 'Style guide (development only)', back: { kind: 'none', why: 'not in the production build' } },
  { path: '*', area: 'error', title: 'Page not found', back: { kind: 'error-home' } },

  // ---- Sign-in pages
  { path: '/login', area: 'sign-in', title: 'Log in', back: SITE },
  { path: '/register', area: 'sign-in', title: 'Start your free shop', back: SITE },
  { path: '/forgot-password', area: 'sign-in', title: 'Forgot password', back: SITE },
  { path: '/reset-password', area: 'sign-in', title: 'Reset password', back: SITE },
  { path: '/verify-email', area: 'sign-in', title: 'Confirm your email', back: SITE },
  { path: '/join', area: 'sign-in', title: 'Join a shop', back: SITE },
  { path: '/platform-admin/recover', area: 'sign-in', title: 'Platform admin recovery', back: SITE },
  { path: '/unsubscribe', area: 'sign-in', title: 'Unsubscribe', back: SITE },
  { path: '/pos/login', area: 'sign-in', title: 'Register log in', back: SITE },

  // ---- Help and legal pages
  { path: '/help', area: 'legal', title: 'Help', back: SITE },
  { path: '/help/:guide', area: 'legal', title: 'One guide', back: SITE },
  { path: '/terms', area: 'legal', title: 'Terms of Service', back: SITE },
  { path: '/privacy', area: 'legal', title: 'Privacy Policy', back: SITE },
  { path: '/contact', area: 'legal', title: 'Contact', back: SITE },

  // ---- Store dashboard
  { path: '/admin', area: 'dashboard', title: 'Dashboard (opens Products)', back: { kind: 'none', why: 'opens Products at once' } },
  { path: '/admin/dashboard', area: 'dashboard', title: 'Home', back: SIDEBAR },
  { path: '/admin/products', area: 'dashboard', title: 'Products', back: SIDEBAR },
  { path: '/admin/products/new', area: 'dashboard', title: 'Add a product', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/products/:productId/edit', area: 'dashboard', title: 'Edit a product', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/products/import', area: 'dashboard', title: 'Import products', back: { kind: 'fixed', to: '/admin/products', label: 'Back to products' } },
  { path: '/admin/collections', area: 'dashboard', title: 'Collections', back: SIDEBAR },
  { path: '/admin/collections/new', area: 'dashboard', title: 'Add a collection', back: { kind: 'fixed', to: '/admin/collections', label: 'Back to collections' } },
  { path: '/admin/collections/:collectionId', area: 'dashboard', title: 'Collection', back: { kind: 'fixed', to: '/admin/collections', label: 'Back to collections' } },
  { path: '/admin/stock', area: 'dashboard', title: 'Stock', back: SIDEBAR },
  { path: '/admin/stock/history', area: 'dashboard', title: 'Stock history', back: { kind: 'fixed', to: '/admin/stock', label: 'Back to stock' } },
  { path: '/admin/stock/locations', area: 'dashboard', title: 'Locations', back: { kind: 'fixed', to: '/admin/stock', label: 'Back to stock' } },
  { path: '/admin/categories', area: 'dashboard', title: 'Categories', back: SIDEBAR },
  { path: '/admin/orders', area: 'dashboard', title: 'Orders', back: SIDEBAR },
  { path: '/admin/orders/drafts', area: 'dashboard', title: 'Drafts', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/drafts/new', area: 'dashboard', title: 'Create an order', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/drafts/:draftId', area: 'dashboard', title: 'Draft order', back: { kind: 'fixed', to: '/admin/orders/drafts', label: 'Back to drafts' } },
  { path: '/admin/orders/packing-slips', area: 'dashboard', title: 'Packing slips', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/orders/:orderId', area: 'dashboard', title: 'One order', back: { kind: 'fixed', to: '/admin/orders', label: 'Back to orders' } },
  { path: '/admin/returns', area: 'dashboard', title: 'Returns', back: SIDEBAR },
  { path: '/admin/customers', area: 'dashboard', title: 'Customers', back: SIDEBAR },
  { path: '/admin/customers/:customerId', area: 'dashboard', title: 'One customer', back: { kind: 'fixed', to: '/admin/customers', label: 'Back to customers' } },
  { path: '/admin/shipping', area: 'dashboard', title: 'Shipping', back: SIDEBAR },
  { path: '/admin/reports', area: 'dashboard', title: 'Reports', back: SIDEBAR },
  { path: '/admin/reports/money', area: 'dashboard', title: 'Money', back: SIDEBAR },
  { path: '/admin/trends', area: 'dashboard', title: 'Trends', back: SIDEBAR },
  { path: '/admin/marketing', area: 'dashboard', title: 'Marketing', back: SIDEBAR },
  { path: '/admin/marketing/emails', area: 'dashboard', title: 'Emails', back: SIDEBAR },
  { path: '/admin/marketing/emails/new', area: 'dashboard', title: 'Write email', back: { kind: 'fixed', to: '/admin/marketing/emails', label: 'Back to emails' } },
  { path: '/admin/marketing/emails/:campaignId', area: 'dashboard', title: 'One email', back: { kind: 'fixed', to: '/admin/marketing/emails', label: 'Back to emails' } },
  { path: '/admin/reviews', area: 'dashboard', title: 'Reviews', back: SIDEBAR },
  { path: '/admin/team', area: 'dashboard', title: 'Team', back: SIDEBAR },
  { path: '/admin/billing', area: 'dashboard', title: 'Plan and billing', back: SIDEBAR },
  { path: '/admin/billing/receipts/:id', area: 'dashboard', title: 'Receipt', back: { kind: 'fixed', to: '/admin/billing', label: 'Back to plan and billing' } },
  { path: '/admin/payments', area: 'dashboard', title: 'Payments', back: SIDEBAR },
  { path: '/admin/voice-notes', area: 'dashboard', title: 'Voice notes', back: SIDEBAR },
  { path: '/admin/account', area: 'dashboard', title: 'Your account', back: SIDEBAR },
  { path: '/admin/settings', area: 'dashboard', title: 'Settings', back: SIDEBAR },
  { path: '/admin/settings/ways-to-pay', area: 'dashboard', title: 'Ways to pay', back: SIDEBAR },
  { path: '/admin/settings/policies', area: 'dashboard', title: 'Policies', back: SIDEBAR },
  { path: '/admin/settings/activity', area: 'dashboard', title: 'Activity', back: SIDEBAR },
  { path: '/admin/theme', area: 'dashboard', title: 'Theme Studio', back: SIDEBAR },
  { path: '/admin/pages', area: 'dashboard', title: 'Pages and menu', back: SIDEBAR },
  { path: '/admin/pages/new', area: 'dashboard', title: 'Write a page', back: { kind: 'fixed', to: '/admin/pages', label: 'Back to pages' } },
  { path: '/admin/pages/:pageId', area: 'dashboard', title: 'One page', back: { kind: 'fixed', to: '/admin/pages', label: 'Back to pages' } },
  { path: '/admin/upgrade', area: 'dashboard', title: 'Upgrade to Pro', back: { kind: 'fixed', to: '/admin/billing', label: 'Back to plan and billing' } },
  { path: '/admin/*', area: 'error', title: 'Dashboard page not found', back: { kind: 'dashboard-fallback' } },

  // ---- Platform (platform admin)
  { path: '/admin/platform', area: 'platform', title: 'Platform', back: { kind: 'none', why: 'the home page for a platform admin' } },
  { path: '/admin/platform/shops', area: 'platform', title: 'Shops', back: SIDEBAR },
  { path: '/admin/platform/shops/:id', area: 'platform', title: 'One shop, for support', back: { kind: 'fixed', to: '/admin/platform/shops', label: 'Back to shops' } },
  { path: '/admin/platform/jobs', area: 'platform', title: 'Background jobs', back: SIDEBAR },
  { path: '/admin/platform/trends', area: 'platform', title: 'Market trends', back: SIDEBAR },
  { path: '/admin/platform/plan-requests', area: 'platform', title: 'Plan payments', back: SIDEBAR },
  { path: '/admin/platform/plan-requests/review', area: 'platform', title: 'Review a plan payment from a link', back: { kind: 'fixed', to: '/admin/platform/plan-requests', label: 'Back to plan payments' } },
  { path: '/admin/platform/plan-requests/:id', area: 'platform', title: 'One plan payment', back: { kind: 'fixed', to: '/admin/platform/plan-requests', label: 'Back to plan payments' } },
  { path: '/admin/platform/feedback', area: 'platform', title: 'Messages', back: SIDEBAR },
  { path: '/admin/platform/feedback/:id', area: 'platform', title: 'One message', back: { kind: 'fixed', to: '/admin/platform/feedback', label: 'Back to messages' } },
  { path: '/admin/platform/security', area: 'platform', title: 'Security', back: SIDEBAR },

  // ---- Register (point of sale)
  { path: '/pos', area: 'register', title: 'Register (picks the store)', back: { kind: 'none', why: 'opens the register, or the till login when signed out' } },
  { path: '/pos/:storeId', area: 'register', title: 'Register', back: { kind: 'none', why: 'the home page for a Cashier' } },
  { path: '/pos/:storeId/history', area: 'register', title: 'Sales history', back: { kind: 'tabs' } },
  { path: '/pos/:storeId/summary', area: 'register', title: 'Daily summary', back: { kind: 'tabs' } },
  { path: '/pos/:storeId/*', area: 'error', title: 'Register page not found', back: { kind: 'error-home' } },

  // ---- A shop
  { path: '/store/:storeId', area: 'shop', title: 'Shop home', back: { kind: 'none', why: 'the shop\'s home' } },
  { path: '/store/:storeId/products', area: 'shop', title: 'All products, a category or search', back: SHOP },
  { path: '/store/:storeId/collections/:collectionId', area: 'shop', title: 'A collection', back: SHOP },
  { path: '/store/:storeId/pages/:slug', area: 'shop', title: 'A page the shop wrote', back: SHOP },
  { path: '/store/:storeId/products/:productId', area: 'shop', title: 'Product', back: { kind: 'list' } },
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
 * The back button above a dashboard or Platform page, from the table: an inner page's parent. Null on the
 * pages in the sidebar. `storeHome` is where the person's shop starts for them, or null with no shop.
 */
export function dashboardBack(pathname: string, storeHome: string | null): { to: string; label: string } | null {
  const found = findRoute(pathname)
  if (!found || !pathname.startsWith('/admin')) return null
  const { back } = found.entry
  if (back.kind === 'fixed') return { to: fill(back.to, found.params), label: back.label }
  if (back.kind !== 'dashboard-fallback') return null
  if (pathname.startsWith('/admin/platform/')) return { to: PLATFORM.to, label: PLATFORM.label }
  return storeHome ? { to: storeHome, label: backLabel(storeHome) } : null
}

/**
 * The back button on a shop page, from the table: "Back to cart" on checkout, "Back to your orders" on one
 * order, and on a product the search, filtered list or collection it was opened from (`list` is that
 * list's address after the shop's own). Null everywhere else: the shop's name and menu are in the header.
 */
export function shopBack(pathname: string, list?: string): { to: string; label: string } | null {
  const found = findRoute(pathname)
  if (!found || found.entry.area !== 'shop') return null
  const { back } = found.entry
  if (back.kind === 'fixed') return { to: fill(back.to, found.params), label: back.label }
  if (back.kind === 'list' && list) return { to: `${fill('/store/:storeId', found.params)}${list}`, label: 'Back to results' }
  return null
}
