import { apiFetch } from './apiClient'
import { queryString } from './ordersApi'

export interface ActivityLine {
  id: string
  who: string
  /** The rest of the sentence: "changed the ways to pay". */
  what: string
  createdAt: string
}

/** Who changed what in a shop, and deleting it. All of its data is a file at `/stores/:id/data`. */
export const shopDataApi = {
  activity: (storeId: string, before?: string) => apiFetch<{ data: ActivityLine[]; more: boolean }>(`/stores/${storeId}/activity${queryString({ before })}`),
  askDeletion: (storeId: string, password: string) => apiFetch<{ deleteAt: string }>(`/stores/${storeId}/deletion`, { method: 'POST', body: { password } }),
  stopDeletion: (storeId: string) => apiFetch<void>(`/stores/${storeId}/deletion`, { method: 'DELETE' }),
}
