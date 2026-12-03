/**
 * Demo stores: every demo store's address starts with this (backend/src/lib/demo.ts, where nobody can
 * register one). Used to show "Send feedback" in demo shops only, never in a real merchant's shop.
 */
export const DEMO_SLUG_PREFIX = 'demo-scout-'

export const isDemoSlug = (slug: string | null | undefined): boolean => !!slug && slug.startsWith(DEMO_SLUG_PREFIX)
