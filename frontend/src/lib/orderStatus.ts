import type { OrderStatus } from '../types/commerce'

type Tone = 'success' | 'warning' | 'danger' | 'neutral'

/** Status names as a shopper reads them. */
export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'neutral' },
  paid: { label: 'Processing', tone: 'warning' },
  fulfilled: { label: 'Fulfilled', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'neutral' },
}

/**
 * The same statuses as the merchant reads them: what the order needs from them next. Only the one that
 * needs work is coloured, so it stands out in a long list.
 */
export const MERCHANT_STATUS_META: Record<OrderStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Unpaid', tone: 'neutral' },
  paid: { label: 'To ship', tone: 'warning' },
  fulfilled: { label: 'Shipped', tone: 'neutral' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  refunded: { label: 'Refunded', tone: 'neutral' },
}
