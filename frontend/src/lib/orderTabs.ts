import type { OrderListFilters, OrderStatus } from '../types/commerce'

/** The views above the orders list: what needs work first, then what is done. */
export const ORDER_TABS = [
  { key: 'all', label: 'All', filter: {} },
  { key: 'to_ship', label: 'To ship', filter: { view: 'to_ship' } },
  { key: 'unpaid', label: 'Unpaid', filter: { view: 'unpaid' } },
  { key: 'shipped', label: 'Shipped', filter: { view: 'shipped' } },
  { key: 'completed', label: 'Completed', filter: { status: 'completed' } },
  { key: 'cancelled', label: 'Cancelled', filter: { status: 'cancelled' } },
  { key: 'refunded', label: 'Refunded', filter: { status: 'refunded' } },
] as const satisfies readonly { key: string; label: string; filter: Pick<OrderListFilters, 'view' | 'status'> }[]

/** Addresses saved before the views looked at shipping as well as payment. */
const OLD: Partial<Record<OrderStatus, string>> = { paid: 'to_ship', pending: 'unpaid', fulfilled: 'shipped' }

export function orderTab(status: string | null) {
  const key = OLD[status as OrderStatus] ?? status
  return ORDER_TABS.find((t) => t.key === key) ?? ORDER_TABS[0]
}
