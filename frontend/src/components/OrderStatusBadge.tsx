import { Badge } from './ui/Badge'
import { ORDER_STATUS_META, merchantStatus } from '../lib/orderStatus'
import type { Order, OrderStatus } from '../types/commerce'

/** The status in the shopper's words. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status]
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

/** The status in the shop's own words: what the order needs next. */
export function MerchantStatusBadge({ order }: { order: Order }) {
  const meta = merchantStatus(order)
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}
