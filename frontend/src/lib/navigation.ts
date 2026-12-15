/**
 * Where a signed-in person belongs, and which store's dashboard they may be offered (Prompt 9, Issue 3).
 *
 * These are routing hints only. They decide which link is shown, never what anyone may do: every
 * dashboard request is checked again on the server, per store and per permission. `stores` is the
 * signed-in user's own list from GET /users/me/stores, so nothing here can point at another
 * store's dashboard. Pure functions, tested in tests/navigation.test.ts.
 */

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
