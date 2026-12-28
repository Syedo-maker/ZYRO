/**
 * Where a signed-in person belongs, and which store's dashboard they may be offered (Prompt 9, Issue 3).
 *
 * These are routing hints only. They decide which link is shown, never what anyone may do: every
 * dashboard request is checked again on the server, per store and per permission. `stores` is the
 * signed-in user's own list from GET /users/me/stores, so nothing here can point at another
 * store's dashboard. Pure functions, tested in tests/navigation.test.ts.
 */

import { backLabel, dashboardBack } from './routeMap.ts'

export interface NavStore {
  id: string
  name: string
  role: 'owner' | 'staff'
  permissions: string[]
}

export interface NavUser {
  platformAdmin?: boolean
}

/** A Cashier only sells at the counter: the register is their home. */
export function isCashierOnly(store: NavStore): boolean {
  return store.role === 'staff' && !store.permissions.includes('analytics_read') && !store.permissions.includes('products_write') && store.permissions.includes('pos_sell')
}

/** The dashboard home for one of the user's own stores: owner and Manager to the dashboard, Cashier to the register. */
export function dashboardPathFor(store: NavStore): string {
  if (store.role === 'owner' || store.permissions.includes('analytics_read')) return '/admin/dashboard'
  if (isCashierOnly(store)) return `/pos/${store.id}`
  return '/admin/products'
}

/**
 * Where the ZYRO logo and "Go to dashboard" take someone. Signed out: the landing page. A platform
 * admin with no store of their own: Platform. Someone with no store (a shopper): the shop directory.
 */
export function homePath(user: NavUser | null, stores: readonly NavStore[], active: NavStore | null = null): string {
  if (!user) return '/'
  const store = active ?? stores[0] ?? null
  if (!store) return user.platformAdmin ? '/admin/platform' : '/shop'
  return dashboardPathFor(store)
}

/**
 * Whether the sign-up page ("Start your store") is open to this person: a visitor, or someone signed
 * in with no store who is not a platform admin. Sign-up sends everyone else to their own home, so
 * they are never offered the link.
 */
export function canStartStore(user: NavUser | null, stores: readonly NavStore[]): boolean {
  return !user || (stores.length === 0 && !user.platformAdmin)
}

/** The label for that place, in the words the person expects. */
export function homeLabel(path: string): string {
  if (path.startsWith('/admin/platform')) return 'Go to Platform'
  if (path.startsWith('/pos/')) return 'Go to the register'
  if (path.startsWith('/admin')) return 'Go to dashboard'
  return 'Browse shops'
}

/** The same place, as a short menu entry. */
export function menuLabel(path: string): string {
  if (path.startsWith('/admin/platform')) return 'Platform'
  if (path.startsWith('/pos/')) return 'Register'
  if (path.startsWith('/admin')) return 'Dashboard'
  return 'Browse shops'
}

/** The user's own store with this id, or null. The only way the storefront offers a way back to a dashboard. */
export function ownStore(stores: readonly NavStore[], storeId: string | undefined | null): NavStore | null {
  if (!storeId) return null
  return stores.find((s) => s.id === storeId) ?? null
}

/** Which of the user's stores the dashboard shows: the one they picked, if it is still theirs, else the first. */
export function pickActiveStore<T extends NavStore>(stores: readonly T[], pickedId: string | null): T | null {
  return stores.find((s) => s.id === pickedId) ?? stores[0] ?? null
}

/** Where the picked store is remembered on this browser (AuthContext reads and writes it). */
export const ACTIVE_STORE_KEY = 'zyro.activeStore'

/**
 * After logging in: the same home as the logo, for the store they would be shown. Owner and Manager
 * go to the dashboard, a Cashier to the register. Null when they have no store, and the shopper
 * landing rule applies (lib/experience.ts).
 */
export function homeAfterLogin(stores: readonly NavStore[], pickedId: string | null): string | null {
  const store = pickActiveStore(stores, pickedId)
  return store ? dashboardPathFor(store) : null
}

/** The words for a home page, from the route map (one copy). */
export { backLabel }

/**
 * Where the bar on the shop directory and on other people's storefronts leads: the signed-in
 * person's own home, when that home is somewhere else (Platform, a dashboard, a register). Null for
 * a visitor or a shopper, whose home is the shop directory itself, so they never see the bar.
 */
export function browsingHome(user: NavUser | null, stores: readonly NavStore[], active: NavStore | null = null): string | null {
  if (!user) return null
  const home = homePath(user, stores, active)
  return home === '/shop' ? null : home
}

/**
 * The person's own home, seen from a shop: on their own shop, that shop's home for them (its
 * dashboard, or the register for a Cashier); on anyone else's, their usual home. Null for a visitor
 * or a shopper. One rule for the storefront's top bar and the product page's "Way back" row.
 */
export function shopHome(user: NavUser | null, stores: readonly NavStore[], active: NavStore | null, storeId: string): string | null {
  if (!user) return null
  const mine = ownStore(stores, storeId)
  return mine ? dashboardPathFor(mine) : browsingHome(user, stores, active)
}

/** The platform admin's own pages, in the account menu on every page that has it. */
export const PLATFORM_LINKS: readonly { to: string; label: string }[] = [
  { to: '/admin/platform', label: 'Platform' },
  { to: '/admin/platform/feedback', label: 'Feedback inbox' },
  { to: '/admin/platform/security', label: 'Security' },
]

/** The message on that bar, by role. */
export function browsingMessage(platformAdmin: boolean | undefined): string {
  return platformAdmin ? 'You are browsing the shops as a platform admin.' : 'You are browsing the shops.'
}

/**
 * The fixed parent of a dashboard page, for its "Back to ..." link. Platform pages lead back up the
 * platform pages; store pages lead to the store's home for this person (the dashboard, or the
 * register for a Cashier). Null on a home page itself, which needs no way back. The rows live in the
 * shared route map (lib/routeMap.ts).
 */
export function adminParent(pathname: string, storeHome: string | null): { to: string; label: string } | null {
  return dashboardBack(pathname, storeHome)
}
