import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ShopBackLink } from '../../../components/nav/ShopBackLink'
import { useAuth } from '../../../context/AuthContext'
import { useStore } from '../../../context/StoreContext'
import { OrderStatusBadge } from '../../../components/OrderStatusBadge'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { rowActionStyles } from '../../../components/ui/Button'
import { Spinner } from '../../../components/ui/Spinner'
import { ApiError } from '../../../lib/apiClient'
import { countryName, formatDateTime, formatMoney } from '../../../lib/format'
import { itemsText } from '../../../lib/orderHistory'
import { errorMessage, ordersApi } from '../../../lib/ordersApi'
import type { Order } from '../../../types/commerce'
import { usePageMeta } from '../../../lib/pageMeta'
import { SessionPending } from '../../../components/ui/RequestStates'

const SHIPMENT_LABEL = { pending: 'Preparing your parcel', shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled' } as const

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-bold' : 'text-sm text-text-secondary'}`}>
      <span>{label}</span>
      <span className={strong ? '' : 'font-semibold text-text'}>{value}</span>
    </div>
  )
}

/** One of the shopper's orders: what they bought, what they paid, where it is going and where it is now. */
export function AccountOrderPage() {
  const store = useStore()
  usePageMeta({ title: `Your order | ${store.name}`, description: `Your order at ${store.name}.`, robots: 'noindex' })
  const { orderId = '' } = useParams()
  const { isAuthenticated, isLoading, sessionError } = useAuth()
  const [order, setOrder] = useState<Order | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!isAuthenticated) return
    ordersApi
      .get(store.id, orderId)
      .then(setOrder)
      .catch((e) => (e instanceof ApiError && e.status === 404 ? setMissing(true) : setError(errorMessage(e))))
  }, [store.id, orderId, isAuthenticated])

  if (isLoading || sessionError) return <SessionPending inline label="Loading your order" />
  if (!isAuthenticated) return <Navigate to={`/store/${store.slug}/account/login?next=${encodeURIComponent(`/store/${store.slug}/account/orders/${orderId}`)}`} replace />

  const back = <ShopBackLink />
  if (missing) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="title">Order not found</h1>
        <p className="text-sm text-text-secondary">This order does not exist, or it belongs to another account.</p>
        {back}
      </div>
    )
  }
  if (error) return <Alert>{error}</Alert>
  if (!order) return <Spinner label="Loading your order" />

  const money = (n: number) => formatMoney(n, order.currency)
  const refunded = order.refundedAmount
  const shipments = order.shipments.filter((s) => s.status !== 'cancelled')

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="title">Order #{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-text-secondary">Placed {formatDateTime(order.createdAt)}</p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      <section aria-labelledby="ship-heading" className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ship-heading" className="text-sm font-bold">Delivery</h2>
          <Link to={`/track/${order.trackingToken}`} className={rowActionStyles()}>Track or return</Link>
        </div>
        {shipments.length === 0 ? (
          <p className="mt-2 text-sm text-text-secondary">{order.status === 'cancelled' || order.status === 'refunded' ? 'This order was not sent.' : 'Not sent yet.'}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3 text-sm">
            {shipments.map((s) => (
              <li key={s.id} className="flex flex-col items-start gap-1">
                <Badge tone={s.status === 'delivered' ? 'success' : 'neutral'}>{SHIPMENT_LABEL[s.status]}</Badge>
                <span className="text-text-secondary">{itemsText(s.items)}</span>
                {(s.carrier || s.trackingNumber) && <span className="text-text-secondary">{[s.carrier, s.trackingNumber && `tracking number ${s.trackingNumber}`].filter(Boolean).join(', ')}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="items-heading" className="rounded-2xl border border-border bg-surface p-5">
        <h2 id="items-heading" className="text-sm font-bold">
          Items
        </h2>
        <ul className="mt-3 divide-y divide-border">
          {order.items.map((i, idx) => (
            <li key={idx} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span>
                {i.productTitleSnapshot} <span className="text-text-secondary">x {i.quantity}</span>
              </span>
              <span className="font-semibold">{money(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-col gap-2 border-t border-border pt-4">
          <Row label="Subtotal" value={money(order.subtotal)} />
          {order.discountAmount > 0 && <Row label={`Discount${order.discountCode ? ` (${order.discountCode})` : ''}`} value={`-${money(order.discountAmount)}`} />}
          <Row label="Delivery" value={money(order.shippingAmount)} />
          {order.taxAmount > 0 && <Row label={order.taxIncluded ? 'Tax included' : 'Tax'} value={money(order.taxAmount)} />}
          <Row label="Total" value={money(order.total)} strong />
          {order.savings > 0 && <Row label="You saved" value={money(order.savings)} />}
          {refunded > 0 && <Row label="Refunded" value={money(refunded)} />}
        </div>
      </section>

      {order.shippingAddress && (
        <section aria-labelledby="addr-heading" className="rounded-2xl border border-border bg-surface p-5">
          <h2 id="addr-heading" className="text-sm font-bold">
            Shipping address
          </h2>
          <address className="mt-2 text-sm not-italic leading-relaxed text-text-secondary">
            {order.shippingName && <>{order.shippingName}<br /></>}
            {order.shippingAddress.line1}
            {order.shippingAddress.line2 && <>, {order.shippingAddress.line2}</>}
            <br />
            {[order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.postalCode].filter(Boolean).join(', ')}
            {order.shippingAddress.country && <> ({countryName(order.shippingAddress.country)})</>}
          </address>
        </section>
      )}
    </div>
  )
}
