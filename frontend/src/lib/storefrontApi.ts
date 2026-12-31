import { apiFetch } from './apiClient'
import { getGuestSessionId } from './guestSession'
import type { Cart, CheckoutSessionStatus, Quote, ShippingZone, StoreProfile } from '../types/commerce'
import type { Review } from '../types/shop'
import type { deliveryBody } from './delivery'

/** What an order carries besides the address, however it is paid. */
export interface CheckoutExtras {
  shippingZoneId?: string
  discountCode?: string
  /** The total on screen; the order is refused if it is no longer that. */
  expectedTotal?: number
  /** They ticked "Email me offers". */
  offers?: boolean
  saveAddress?: boolean
}

// Cart and checkout calls identify the shopper by login when there is one, otherwise by
// the guest session id (the API prefers the bearer token when both are present).
const guest = () => ({ 'X-Guest-Session-Id': getGuestSessionId() })

export const storefrontApi = {
  getStore: (storeId: string) => apiFetch<StoreProfile>(`/stores/${storeId}`),
  listShippingZones: (storeId: string) => apiFetch<ShippingZone[]>(`/stores/${storeId}/shipping-zones`),
  /** The storefront's "What customers say" section: recent 4 and 5 star written reviews (Store Themes). */
  featuredReviews: (storeId: string) => apiFetch<{ data: (Review & { productTitle: string })[] }>(`/stores/${storeId}/reviews/featured`),
}

export const cartApi = {
  get: (storeId: string) => apiFetch<Cart>(`/stores/${storeId}/cart`, { headers: guest() }),
  /** `variantId` for a product with options, and only then. */
  add: (storeId: string, item: { productId: string; variantId?: string }, quantity: number) =>
    apiFetch<Cart>(`/stores/${storeId}/cart/items`, { method: 'POST', body: { ...item, quantity }, headers: guest() }),
  setQuantity: (storeId: string, itemId: string, quantity: number) =>
    apiFetch<Cart>(`/stores/${storeId}/cart/items/${encodeURIComponent(itemId)}`, { method: 'PATCH', body: { quantity }, headers: guest() }),
  remove: (storeId: string, itemId: string) =>
    apiFetch<Cart>(`/stores/${storeId}/cart/items/${encodeURIComponent(itemId)}`, { method: 'DELETE', headers: guest() }),
  /** Signed in: brings this browser's guest cart into the account's cart. */
  merge: (storeId: string) => apiFetch<Cart>(`/stores/${storeId}/cart/merge`, { method: 'POST', headers: guest() }),
}

export const checkoutApi = {
  quote: (storeId: string, body: { city?: string; shippingZoneId?: string; discountCode?: string }) =>
    apiFetch<Quote>(`/stores/${storeId}/checkout/quote`, { method: 'POST', body, headers: guest() }),
  /** A card payment: answers with the address of the payment page. */
  createSession: (storeId: string, body: { delivery: ReturnType<typeof deliveryBody> } & CheckoutExtras) =>
    apiFetch<{ checkoutUrl: string }>(`/stores/${storeId}/checkout/session`, { method: 'POST', body, headers: guest() }),
  getSessionStatus: (storeId: string, sessionId: string) =>
    apiFetch<CheckoutSessionStatus>(`/stores/${storeId}/checkout/sessions/${encodeURIComponent(sessionId)}`),
}
