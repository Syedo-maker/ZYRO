import { Badge } from './ui/Badge'
import { MERCHANT_STATUS_META, ORDER_STATUS_META } from '../lib/orderStatus'
import type { OrderStatus } from '../types/commerce'

/** `merchant` uses the shop's own words ("To ship") instead of the shopper's ("Processing"). */
export function OrderStatusBadge({ status, merchant = false }: { status: OrderStatus; merchant?: boolean }) {
  const meta = (merchant ? MERCHANT_STATUS_META : ORDER_STATUS_META)[status]
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}
