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

export interface DnsRecord {
  type: 'A' | 'CNAME' | 'TXT'
  /** As a domain company asks for it: "@" for the domain itself. */
  name: string
  value: string
  found: boolean
  /** The shop opens without it. */
  optional?: boolean
}

export interface ShopDomain {
  /** Whether ZYRO can serve a shop on its own domain here at all. */
  available: boolean
  /** Whether the shop's plan includes one. */
  included: boolean
  /** Addresses at ZYRO the shop had before; they still open it. */
  oldAddresses: string[]
  /** `records` are what is left to add where the domain was bought. */
  domain: { name: string; ready: boolean; records: DnsRecord[] } | null
}

/** The owner's store settings (Settings page). */
export const storeSettingsApi = {
  currency: (storeId: string) => apiFetch<CurrencySetting>(`/stores/${storeId}/currency`),
  setCurrency: (storeId: string, currency: string) =>
    apiFetch<{ currency: string; currencyLocked: boolean }>(`/stores/${storeId}/currency`, { method: 'PATCH', body: { currency } }),

  /** How customers reach the shop; null when not set. */
  contact: (storeId: string) => apiFetch<StoreContact>(`/stores/${storeId}/contact`),
  setContact: (storeId: string, body: StoreContact) => apiFetch<StoreContact>(`/stores/${storeId}/contact`, { method: 'PUT', body }),

  setAddress: (storeId: string, slug: string) => apiFetch<{ slug: string }>(`/stores/${storeId}/address`, { method: 'PUT', body: { slug } }),
  domain: (storeId: string) => apiFetch<ShopDomain>(`/stores/${storeId}/domain`),
  setDomain: (storeId: string, customDomain: string | null) => apiFetch<ShopDomain>(`/stores/${storeId}/domain`, { method: 'PATCH', body: { customDomain } }),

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
