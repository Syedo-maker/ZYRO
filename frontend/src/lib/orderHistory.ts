import type { OrderEmail, OrderEvent } from '../types/commerce'

/** "2 × Shirt, 1 × Cap" */
export const itemsText = (items: { title: string; quantity: number }[] = []) => items.map((i) => `${i.quantity} × ${i.title}`).join(', ')

const parcel = (d: NonNullable<OrderEvent['data']>) =>
  [itemsText(d.items), d.carrier, d.trackingNumber && `tracking number ${d.trackingNumber}`].filter(Boolean).join(', ')

/** One line of an order's history in plain words: what happened, and the details worth keeping. */
export function eventText(e: OrderEvent, money: (n: number) => string): { title: string; detail: string } {
  const d = e.data ?? {}
  switch (e.type) {
    case 'placed':
      return { title: 'Order placed', detail: '' }
    case 'payment_received':
      return { title: `Payment received${d.amount === undefined ? '' : `: ${money(d.amount)}`}`, detail: '' }
    case 'payment_refused':
      return { title: 'Parcel refused by the customer', detail: '' }
    case 'shipped':
      return { title: 'Shipped', detail: parcel(d) }
    case 'shipment_changed':
      return { title: 'Courier details changed', detail: parcel(d) }
    case 'delivered':
      return { title: 'Delivered', detail: parcel(d) }
    case 'refunded':
      return { title: `Refunded${d.amount === undefined ? '' : ` ${money(d.amount)}`}`, detail: [itemsText(d.items), d.reason].filter(Boolean).join('. ') }
    case 'cancelled':
      return { title: 'Order cancelled', detail: d.reason ?? '' }
    case 'note':
      return { title: 'Note', detail: e.message ?? '' }
    case 'return_requested':
      return { title: 'Return requested', detail: [itemsText(d.items), d.reason].filter(Boolean).join('. ') }
    case 'return_approved':
      return { title: 'Return approved', detail: d.reply ?? '' }
    case 'return_declined':
      return { title: 'Return declined', detail: d.reply ?? '' }
  }
}

const EMAIL_NAME: Record<string, string> = {
  order_placed: 'Order received',
  payment_received: 'Payment received',
  shipped: 'Order shipped',
  delivered: 'Order delivered',
  refunded: 'Refund',
  cancelled: 'Order cancelled',
  return_approved: 'Return approved',
  return_declined: 'Return declined',
  new_order: 'New order',
  return_requested: 'Return requested',
}

export function emailText(m: OrderEmail): { title: string; detail: string; failed: boolean } {
  const name = EMAIL_NAME[m.kind] ?? 'Email'
  const failed = m.status === 'failed' || m.status === 'skipped'
  const state = m.status === 'sent' ? 'Email sent' : failed ? 'Email not sent' : 'Email waiting to be sent'
  return { title: `${state}: ${name}`, detail: `To ${m.to}`, failed }
}
