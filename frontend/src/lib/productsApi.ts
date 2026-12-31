import { apiFetch } from './apiClient'
import type { Product, ProductInput, ProductListResponse } from '../types/api'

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
