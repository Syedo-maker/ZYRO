import { apiFetch } from './apiClient'
import { queryString } from './ordersApi'
import type { CollectionInput, OwnerCollection, OwnerProduct, PaginationInfo, Product, ProductInput, ProductListResponse, ProductStatus } from '../types/api'

export const productsApi = {
  /** One page of the store's products, newest first, or the ones matching `q` taken literally. */
  list: (storeId: string, { q, limit = 20, offset = 0 }: { q?: string; limit?: number; offset?: number } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset), ...(q ? { q, exact: '1' } : {}) })
    return apiFetch<ProductListResponse>(`/stores/${storeId}/products?${params}`)
  },
  /** One product of this store. The address names the store, so another store's product is never found here. */
  get: (storeId: string, productId: string) => apiFetch<Product>(`/stores/${storeId}/products/${encodeURIComponent(productId)}`),
  create: (storeId: string, input: ProductInput) =>
    apiFetch<Product>(`/stores/${storeId}/products`, { method: 'POST', body: input }),
  update: (storeId: string, productId: string, input: ProductInput) =>
    apiFetch<Product>(`/stores/${storeId}/products/${productId}`, { method: 'PUT', body: input }),
  /** The stock alone, from the quick control on the products list. */
  setStock: (storeId: string, productId: string, stock: number) =>
    apiFetch<{ id: string; stock: number }>(`/stores/${storeId}/products/${productId}/stock`, { method: 'PATCH', body: { stock } }),
  remove: (storeId: string, productId: string) =>
    apiFetch<void>(`/stores/${storeId}/products/${productId}`, { method: 'DELETE' }),
}

export type BulkProducts =
  | { action: 'status'; ids: string[]; status: ProductStatus }
  | { action: 'category'; ids: string[]; categoryId: string }
  | { action: 'add_tags' | 'remove_tags'; ids: string[]; tags: string[] }
  | { action: 'discount'; ids: string[]; type: 'amount' | 'percent'; value: number }
  | { action: 'delete'; ids: string[] }
export interface BulkProductsResult {
  changed: number
  failed: { id: string; title: string; problem: string }[]
}

export interface ImportPreview {
  total: number
  create: number
  update: number
  errors: number
  /** How many of the new products the shop's plan has no room for. */
  overPlan: number
  /** Problems first; at most 200. */
  rows: { line: number; title: string; action: 'create' | 'update' | 'error'; problem: string | null; variants: number; price: number | null }[]
}
export interface ImportPart {
  total: number
  /** Where to go on from: the import is finished when this reaches `total`. */
  done: number
  created: number
  updated: number
  failed: { line: number; title: string; problem: string }[]
}
const CSV = { 'Content-Type': 'text/csv' }

/** Products as the shop's own team sees them: drafts, archived ones, costs and stock elsewhere. */
export const ownerCatalogApi = {
  list: (storeId: string, query: { q?: string; status?: ProductStatus; limit?: number; offset?: number } = {}) =>
    apiFetch<{ data: OwnerProduct[]; pagination: PaginationInfo }>(`/stores/${storeId}/catalog/products${queryString(query)}`),
  get: (storeId: string, productId: string) => apiFetch<OwnerProduct>(`/stores/${storeId}/catalog/products/${encodeURIComponent(productId)}`),
  bulk: (storeId: string, body: BulkProducts) => apiFetch<BulkProductsResult>(`/stores/${storeId}/catalog/bulk`, { method: 'POST', body }),
  /** For downloadFile. */
  exportPath: (storeId: string, status?: ProductStatus) => `/stores/${storeId}/catalog/export${queryString({ status })}`,
  previewImport: (storeId: string, csv: string) =>
    apiFetch<ImportPreview>(`/stores/${storeId}/catalog/import/preview`, { method: 'POST', body: csv, headers: CSV }),
  /** Saves the next few products of the file; asked again from `done` until all are in. */
  importPart: (storeId: string, csv: string, offset: number) =>
    apiFetch<ImportPart>(`/stores/${storeId}/catalog/import?offset=${offset}`, { method: 'POST', body: csv, headers: CSV }),
}

export const collectionsApi = {
  list: (storeId: string) => apiFetch<OwnerCollection[]>(`/stores/${storeId}/catalog/collections`),
  get: (storeId: string, id: string) => apiFetch<OwnerCollection>(`/stores/${storeId}/catalog/collections/${encodeURIComponent(id)}`),
  create: (storeId: string, body: CollectionInput) => apiFetch<OwnerCollection>(`/stores/${storeId}/catalog/collections`, { method: 'POST', body }),
  update: (storeId: string, id: string, body: CollectionInput) => apiFetch<OwnerCollection>(`/stores/${storeId}/catalog/collections/${id}`, { method: 'PUT', body }),
  remove: (storeId: string, id: string) => apiFetch<void>(`/stores/${storeId}/catalog/collections/${id}`, { method: 'DELETE' }),
}

export const uploadsApi = {
  uploadImage: async (storeId: string, file: File): Promise<string> => {
    const form = new FormData()
    form.append('file', file)
    const { url } = await apiFetch<{ url: string }>(`/stores/${storeId}/uploads/images`, {
      method: 'POST',
      body: form,
    })
    return url
  },
}
