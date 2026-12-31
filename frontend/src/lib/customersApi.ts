import { apiFetch } from './apiClient'
import { queryString } from './ordersApi'
import type { PaginationInfo } from '../types/api'
import type { ReturnStatus } from '../types/commerce'
import type { Customer, CustomerInput, CustomerRow, CustomerSort, DraftInput, DraftOrder, DraftPayment, ReturnRow, SearchResults, TrackedOrder } from '../types/customers'

type Paged<T> = { data: T[]; pagination: PaginationInfo }

export const customersApi = {
  list: (storeId: string, query: { q?: string; tag?: string; sort?: CustomerSort; limit?: number; offset?: number } = {}) =>
    apiFetch<Paged<CustomerRow> & { currency: string }>(`/stores/${storeId}/customers${queryString(query)}`),
  tags: (storeId: string) => apiFetch<{ tags: string[] }>(`/stores/${storeId}/customers/tags`),
  get: (storeId: string, customerId: string) => apiFetch<Customer>(`/stores/${storeId}/customers/${customerId}`),
  create: (storeId: string, body: CustomerInput) => apiFetch<Customer>(`/stores/${storeId}/customers`, { method: 'POST', body }),
  update: (storeId: string, customerId: string, body: CustomerInput) =>
    apiFetch<Customer>(`/stores/${storeId}/customers/${customerId}`, { method: 'PATCH', body }),
  /** Forgets the person; the shop's sales stay. The owner's alone. */
  remove: (storeId: string, customerId: string) => apiFetch<void>(`/stores/${storeId}/customers/${customerId}`, { method: 'DELETE' }),
}

/** Orders the shop writes for a customer (a phone or WhatsApp order). */
export const draftsApi = {
  list: (storeId: string, query: { limit?: number; offset?: number } = {}) =>
    apiFetch<Paged<DraftOrder>>(`/stores/${storeId}/draft-orders${queryString(query)}`),
  get: (storeId: string, draftId: string) => apiFetch<DraftOrder>(`/stores/${storeId}/draft-orders/${draftId}`),
  create: (storeId: string, body: DraftInput) => apiFetch<DraftOrder>(`/stores/${storeId}/draft-orders`, { method: 'POST', body }),
  update: (storeId: string, draftId: string, body: DraftInput) =>
    apiFetch<DraftOrder>(`/stores/${storeId}/draft-orders/${draftId}`, { method: 'PUT', body }),
  remove: (storeId: string, draftId: string) => apiFetch<void>(`/stores/${storeId}/draft-orders/${draftId}`, { method: 'DELETE' }),
  place: (storeId: string, draftId: string, payment: DraftPayment) =>
    apiFetch<{ orderId: string; orderNumber: number }>(`/stores/${storeId}/draft-orders/${draftId}/place`, { method: 'POST', body: { payment } }),
}

export const returnsApi = {
  list: (storeId: string, query: { status?: ReturnStatus; limit?: number; offset?: number } = {}) =>
    apiFetch<Paged<ReturnRow>>(`/stores/${storeId}/returns${queryString(query)}`),
  decide: (storeId: string, returnId: string, decision: 'approve' | 'decline', reply?: string) =>
    apiFetch<unknown>(`/stores/${storeId}/returns/${returnId}`, { method: 'PATCH', body: { decision, reply } }),
}

/** The public tracking page: the token in the address is the only key. */
export const trackingApi = {
  get: (token: string) => apiFetch<TrackedOrder>(`/track/${encodeURIComponent(token)}`),
  requestReturn: (token: string, body: { items: { orderItemId: string; quantity: number }[]; reason: string }) =>
    apiFetch<TrackedOrder>(`/track/${encodeURIComponent(token)}/returns`, { method: 'POST', body }),
}

export const storeSearchApi = {
  search: (storeId: string, q: string) => apiFetch<SearchResults>(`/stores/${storeId}/search${queryString({ q })}`),
}
