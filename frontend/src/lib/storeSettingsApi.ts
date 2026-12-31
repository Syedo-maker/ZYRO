import { apiFetch } from './apiClient'
import type { DirectoryListing } from '../types/directory'

export interface CurrencySetting {
  currency: string
  /** True once the store has sold anything, or while a shopper is part-way through paying. */
  locked: boolean
  /** Why it is locked, in words for the merchant; null when it is not. */
  reason: string | null
  options: { code: string; name: string }[]
}

export interface StoreContact {
  contactEmail: string | null
  contactPhone: string | null
}

export interface StoreTax {
  /** A percentage. */
  taxRate: number
  /** True when the prices already hold it. */
  pricesIncludeTax: boolean
}

/** The owner's store settings (Settings page). */
export const storeSettingsApi = {
  currency: (storeId: string) => apiFetch<CurrencySetting>(`/stores/${storeId}/currency`),
  setCurrency: (storeId: string, currency: string) =>
    apiFetch<{ currency: string; currencyLocked: boolean }>(`/stores/${storeId}/currency`, { method: 'PATCH', body: { currency } }),

  /** How customers reach the shop; null when not set. */
  contact: (storeId: string) => apiFetch<StoreContact>(`/stores/${storeId}/contact`),
  setContact: (storeId: string, body: StoreContact) => apiFetch<StoreContact>(`/stores/${storeId}/contact`, { method: 'PUT', body }),

  tax: (storeId: string) => apiFetch<StoreTax>(`/stores/${storeId}/tax`),
  setTax: (storeId: string, body: StoreTax) => apiFetch<StoreTax>(`/stores/${storeId}/tax`, { method: 'PUT', body }),

  /** Issue 2: whether this shop appears in the public directory at /shop, and if not, why. */
  directoryListing: (storeId: string) => apiFetch<DirectoryListing>(`/stores/${storeId}/directory-listing`),
  setDirectoryListing: (storeId: string, body: { listedInDirectory?: boolean; description?: string | null }) =>
    apiFetch<{ listedInDirectory: boolean; description: string | null }>(`/stores/${storeId}/branding`, { method: 'PATCH', body }),

  /** "Include my shop's sales in shared platform trends" (Product Scout, Trend Scout); on by default. */
  trendSharing: (storeId: string) => apiFetch<{ shareSalesInTrends: boolean }>(`/stores/${storeId}/trend-sharing`),
  setTrendSharing: (storeId: string, shareSalesInTrends: boolean) =>
    apiFetch<{ shareSalesInTrends: boolean }>(`/stores/${storeId}/trend-sharing`, { method: 'PUT', body: { shareSalesInTrends } }),
}
