import { apiFetch } from './apiClient'
import { queryString } from './ordersApi'
import type { PaginationInfo } from '../types/api'

export type StockState = 'ok' | 'low' | 'out'

/** One thing the shop sells, at one location: a product, or one of its options. */
export interface StockRow {
  productId: string
  variantId: string
  title: string
  variantTitle: string | null
  sku: string | null
  image: string | null
  quantity: number
  /** The count at which it is called low; null means the usual one. */
  lowAt: number | null
  state: StockState
}

export interface StockList {
  location: { id: string; name: string }
  usualLowAt: number
  counts: { all: number; low: number; out: number }
  data: StockRow[]
  pagination: PaginationInfo
}

/** Why a count was changed by hand. */
export const STOCK_REASONS = [
  { value: 'count', label: 'Counted again' },
  { value: 'received', label: 'New stock received' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'lost', label: 'Lost or stolen' },
  { value: 'given_away', label: 'Given away' },
  { value: 'other', label: 'Other' },
] as const
export type StockReason = (typeof STOCK_REASONS)[number]['value']

export interface StockChange {
  id: string
  productId: string
  variantId: string
  title: string | null
  variantTitle: string | null
  type: string
  reason: string | null
  note: string | null
  change: number
  after: number
  location: string
  by: string | null
  order: { id: string; number: number } | null
  createdAt: string
}

export interface StockLocation {
  id: string
  name: string
  /** Online orders and the register sell from this one. */
  isDefault: boolean
  units: number
}

type Item = { productId: string; variantId?: string }

export const stockApi = {
  list: (storeId: string, query: { q?: string; state?: 'low' | 'out'; location?: string; limit?: number; offset?: number } = {}) =>
    apiFetch<StockList>(`/stores/${storeId}/stock${queryString(query)}`),
  history: (storeId: string, query: { productId?: string; variantId?: string; location?: string; limit?: number; offset?: number } = {}) =>
    apiFetch<{ data: StockChange[]; pagination: PaginationInfo }>(`/stores/${storeId}/stock/history${queryString(query)}`),
  adjust: (storeId: string, body: { locationId?: string; items: (Item & ({ set: number } | { by: number }))[]; reason: StockReason; note?: string }) =>
    apiFetch<{ data: { productId: string; variantId: string; quantity: number }[] }>(`/stores/${storeId}/stock/adjust`, { method: 'POST', body }),
  transfer: (storeId: string, body: { fromLocationId: string; toLocationId: string; items: (Item & { quantity: number })[] }) =>
    apiFetch<void>(`/stores/${storeId}/stock/transfer`, { method: 'POST', body }),
  setLowAt: (storeId: string, body: Item & { locationId?: string; lowAt: number | null }) =>
    apiFetch<void>(`/stores/${storeId}/stock/low-at`, { method: 'PUT', body }),
}

export const locationsApi = {
  list: (storeId: string) => apiFetch<StockLocation[]>(`/stores/${storeId}/locations`),
  create: (storeId: string, name: string) => apiFetch<StockLocation>(`/stores/${storeId}/locations`, { method: 'POST', body: { name } }),
  update: (storeId: string, id: string, body: { name?: string; isDefault?: true }) =>
    apiFetch<StockLocation>(`/stores/${storeId}/locations/${id}`, { method: 'PATCH', body }),
  remove: (storeId: string, id: string) => apiFetch<void>(`/stores/${storeId}/locations/${id}`, { method: 'DELETE' }),
}

const REASON_WORDS: Record<string, string> = {
  ...Object.fromEntries(STOCK_REASONS.map((r) => [r.value, r.label])),
  transfer: 'Moved',
  product_edit: 'Product edited',
  import: 'Imported',
  options_changed: 'Option removed',
  offline_sale: 'Sold while offline, count was too low',
}
const TYPE_WORDS: Record<string, string> = { initial: 'First stock', sale: 'Sold', return: 'Returned', restock: 'Put back in stock', adjustment: 'Changed by hand' }

/** What happened to the stock, in a few words. */
export const stockChangeLabel = (c: Pick<StockChange, 'type' | 'reason'>) =>
  (c.type !== 'initial' && c.reason && REASON_WORDS[c.reason]) || TYPE_WORDS[c.type] || 'Changed'
