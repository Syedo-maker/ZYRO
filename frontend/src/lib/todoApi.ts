import { apiFetch } from './apiClient'

/** GET /stores/{id}/to-do: what is waiting for the merchant right now, counted over the whole store. */
export interface StoreToDo {
  toShip: number
  transfersToCheck: number
  cashToCollect: number
  returnsToAnswer: number
  products: number
  lowStock: { total: number; items: { productId: string; variantId: string; title: string; quantity: number; daysOfSupply: number | null }[] }
}

export const todoApi = {
  get: (storeId: string) => apiFetch<StoreToDo>(`/stores/${storeId}/to-do`),
}
