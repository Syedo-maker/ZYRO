import { apiFetch } from './apiClient'
import type {
  OrderDetail,
  OrderListFilters,
  OrderListResponse,
  OrderShipment,
  ShippingZone,
  ShippingZoneInput,
} from '../types/commerce'

export function queryString(filters: object): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export interface RefundInput {
  items?: { orderItemId: string; quantity: number; shipped?: boolean }[]
  /** Replaces the amount worked out from the items. */
  amount?: number
  shipping?: boolean
  restock?: boolean
  reason?: string
  returnRequestId?: string
}

export interface RefundPreview {
  /** What the chosen items are worth, after discounts and with tax. */
  items: number
  shipping: number
  amount: number
  remaining: number
  currency: string
}

export interface ParcelInput {
  carrier?: string
  trackingNumber?: string
  status?: OrderShipment['status']
  items?: { orderItemId: string; quantity: number }[]
}

export type BulkInput = { action: 'ship'; orderIds: string[] } | { action: 'add_tag' | 'remove_tag'; orderIds: string[]; tag: string }
export interface BulkResult {
  done: number
  failed: { orderId: string; orderNumber: number | null; reason: string }[]
}

export const ordersApi = {
  list: (storeId: string, filters: OrderListFilters = {}) =>
    apiFetch<OrderListResponse>(`/stores/${storeId}/orders${queryString(filters)}`),
  /** The history, emails and return requests are only in the answer for the shop's own staff. */
  get: (storeId: string, orderId: string) => apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}`),
  tags: (storeId: string) => apiFetch<{ tags: string[] }>(`/stores/${storeId}/orders/tags`),
  cancel: (storeId: string, orderId: string) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/status`, { method: 'PATCH', body: { status: 'cancelled' } }),
  refundPreview: (storeId: string, orderId: string, body: RefundInput) =>
    apiFetch<RefundPreview>(`/stores/${storeId}/orders/${orderId}/refund/preview`, { method: 'POST', body }),
  refund: (storeId: string, orderId: string, body: RefundInput) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/refund`, { method: 'POST', body }),
  /** Finishes a card refund that never got an answer. The customer is not paid twice. */
  resumeRefund: (storeId: string, orderId: string) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/refund/resume`, { method: 'POST' }),
  addShipment: (storeId: string, orderId: string, body: ParcelInput) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/shipments`, { method: 'POST', body }),
  updateShipment: (storeId: string, orderId: string, shipmentId: string, body: ParcelInput) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/shipments/${shipmentId}`, { method: 'PATCH', body }),
  addNote: (storeId: string, orderId: string, message: string) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/notes`, { method: 'POST', body: { message } }),
  setTags: (storeId: string, orderId: string, tags: string[]) =>
    apiFetch<OrderDetail>(`/stores/${storeId}/orders/${orderId}/tags`, { method: 'PUT', body: { tags } }),
  bulk: (storeId: string, body: BulkInput) => apiFetch<BulkResult>(`/stores/${storeId}/orders/bulk`, { method: 'POST', body }),
}

export const shippingZonesApi = {
  /** The admin's list (needs orders_write); checkout reads the public one through storefrontApi. */
  list: (storeId: string) => apiFetch<ShippingZone[]>(`/stores/${storeId}/shipping-zones/manage`),
  create: (storeId: string, input: ShippingZoneInput) =>
    apiFetch<ShippingZone>(`/stores/${storeId}/shipping-zones`, { method: 'POST', body: input }),
  update: (storeId: string, zoneId: string, input: ShippingZoneInput) =>
    apiFetch<ShippingZone>(`/stores/${storeId}/shipping-zones/${zoneId}`, { method: 'PUT', body: input }),
  remove: (storeId: string, zoneId: string) =>
    apiFetch<void>(`/stores/${storeId}/shipping-zones/${zoneId}`, { method: 'DELETE' }),
}

/** Titles that only name the kind of failure; their detail is the sentence for the person. */
const KIND_ONLY = ['Insufficient stock', 'Request validation failed', 'Conflict with the current state', 'Service unavailable']

/** A readable message for an API failure, falling back to a generic one. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof Error) {
    const detail = (err as { detail?: string }).detail
    if (detail && KIND_ONLY.includes(err.message)) return detail
    return detail ? `${err.message}: ${detail}` : err.message
  }
  return fallback
}
