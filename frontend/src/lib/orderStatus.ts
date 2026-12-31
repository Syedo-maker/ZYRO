import type { Order, OrderPayment, OrderStatus } from '../types/commerce'

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral'
export interface StatusLabel {
  label: string
  tone: StatusTone
}

/** Status names as a shopper reads them. */
export const ORDER_STATUS_META: Record<OrderStatus, StatusLabel> = {
  pending: { label: 'Pending', tone: 'neutral' },
  paid: { label: 'Processing', tone: 'warning' },
  fulfilled: { label: 'Fulfilled', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  refunded: { label: 'Refunded', tone: 'neutral' },
}

type StatusFields = Pick<Order, 'status' | 'fulfilment' | 'channel'> & { payments: Pick<OrderPayment, 'method' | 'status'>[] }

const isCashOnDelivery = (o: StatusFields) => o.payments.some((p) => p.method === 'cod' && p.status === 'pending')

/** Whether something in the order can be sent now: it is paid, or the courier collects the cash. */
export const canShip = (o: StatusFields) =>
  o.channel === 'online' && (o.fulfilment === 'unshipped' || o.fulfilment === 'partial') && (o.status === 'paid' || (o.status === 'pending' && isCashOnDelivery(o)))

/**
 * The order in the merchant's words: what it needs from them next. Only what needs work is coloured, so
 * it stands out in a long list.
 */
export function merchantStatus(o: StatusFields): StatusLabel {
  if (o.status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' }
  if (o.status === 'refunded') return { label: 'Refunded', tone: 'neutral' }
  if (canShip(o)) return { label: o.fulfilment === 'partial' ? 'Part shipped' : 'To ship', tone: 'warning' }
  if (o.status === 'pending') return isCashOnDelivery(o) ? { label: o.fulfilment === 'delivered' ? 'Cash due' : 'Shipped', tone: o.fulfilment === 'delivered' ? 'warning' : 'neutral' } : { label: 'Unpaid', tone: 'neutral' }
  if (o.fulfilment === 'delivered') return { label: 'Delivered', tone: 'neutral' }
  if (o.status === 'completed') return { label: 'Completed', tone: 'neutral' }
  return { label: 'Shipped', tone: 'neutral' }
}

export const METHOD_LABEL: Record<OrderPayment['method'], string> = {
  stripe: 'Card',
  card: 'Card',
  cash: 'Cash',
  other: 'Paid another way',
  cod: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  gateway: 'Online payment',
}

/** The money side of an order in a few words, for a list. */
export function paymentLabel(o: Pick<Order, 'paymentStatus' | 'status' | 'payments'>): string {
  if (o.paymentStatus === 'unpaid') return o.payments[0]?.method === 'cod' ? 'Cash on delivery' : 'Unpaid'
  if (o.paymentStatus === 'partially_refunded') return 'Part refunded'
  if (o.paymentStatus === 'refunded') return 'Refunded'
  return o.paymentStatus === 'paid' ? 'Paid' : 'Not paid'
}
