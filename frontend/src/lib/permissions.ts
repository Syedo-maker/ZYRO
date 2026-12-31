import type { MyStore } from '../types/store'

/** A store permission as the API spells it. */
export type StorePermission = 'products_write' | 'orders_write' | 'discounts_write' | 'analytics_read' | 'pos_sell' | 'inventory_write' | 'refunds'

/** Whoever may edit products may set their stock too, so either opens the Stock page. */
export const MAY_STOCK: readonly StorePermission[] = ['inventory_write', 'products_write']

/**
 * Whether the signed-in user may do this in the store: the owner always may, staff only with the
 * permission (GET /users/me/stores lists them). Used to offer only what will work; the server still
 * checks every request for itself. Of several permissions, any one is enough.
 */
export function can(store: MyStore | null | undefined, permission: StorePermission | readonly StorePermission[]): boolean {
  if (!store) return false
  return store.role === 'owner' || [permission].flat().some((p) => (store.permissions ?? []).includes(p))
}
