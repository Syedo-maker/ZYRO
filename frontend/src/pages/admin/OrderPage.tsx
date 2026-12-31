import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { OrderStatusBadge } from '../../components/OrderStatusBadge'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { ApiError } from '../../lib/apiClient'
import { formatDateTime, formatMoney } from '../../lib/format'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import type { Order } from '../../types/commerce'
import { NeedsPermission } from './NeedsPermission'
import { RefundDialog } from './RefundDialog'
import { ShipmentSection } from './ShipmentSection'

const METHOD_LABEL: Record<Order['payments'][number]['method'], string> = {
  stripe: 'Card',
  card: 'Card',
  cash: 'Cash',
  other: 'Other',
  cod: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  gateway: 'Payment gateway',
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-border pt-3 text-base font-semibold' : 'text-sm'}`}>
      <dt className={strong ? '' : 'text-text-secondary'}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function OrderView({ order, storeId, mayRefund, onChanged }: { order: Order; storeId: string; mayRefund: boolean; onChanged: (order: Order) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const toast = useToast()

  const money = (n: number) => formatMoney(n, order.currency)
  const name = order.customer?.name ?? order.shippingName
  const email = order.customer?.email ?? order.guestEmail
  const unpaid = order.status === 'pending'
  // Cancelling a paid order refunds it, so both need the Refunds permission; the server checks again.
  const canCancel = mayRefund && order.status === 'paid'
  const canRefund = mayRefund && (order.status === 'paid' || order.status === 'fulfilled' || order.status === 'completed')
  const canShip = order.channel === 'online' && (order.status === 'paid' || order.status === 'fulfilled')
  const address = order.shippingAddress
  const refund = order.refunds[0]

  async function cancel() {
    setBusy(true)
    setError(null)
    try {
      onChanged(await ordersApi.updateStatus(storeId, order.id, 'cancelled'))
      toast.success('Order cancelled.')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setCancelOpen(false)
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title={`Order #${order.orderNumber}`} badge={<OrderStatusBadge status={order.status} merchant />}>
        {canCancel && <Button variant="secondary" disabled={busy} onClick={() => setCancelOpen(true)}>Cancel order</Button>}
        {canRefund && <Button variant="secondary" disabled={busy} onClick={() => setRefundOpen(true)}>Refund</Button>}
      </PageHeader>
      <p className="-mt-3 text-sm text-text-secondary">
        {order.channel === 'pos' ? 'In-store' : 'Online'}, {formatDateTime(order.createdAt)}
      </p>
      {error && <Alert>{error}</Alert>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Items">
            <ul role="list" className="flex flex-col gap-3 text-sm">
              {order.items.map((item, i) => (
                <li key={i} className="flex gap-4">
                  <span className="min-w-0 flex-1 break-words">{item.productTitleSnapshot}</span>
                  <span className="text-text-secondary tabular-nums">× {item.quantity}</span>
                  <span className="min-w-20 text-right tabular-nums">{money(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
              <Row label="Subtotal" value={money(order.subtotal)} />
              {order.discountAmount > 0 && <Row label="Discount" value={`−${money(order.discountAmount)}`} />}
              {order.channel === 'online' && <Row label="Shipping" value={money(order.shippingAmount)} />}
              <Row label="Tax" value={money(order.taxAmount)} />
              <Row label="Total" value={money(order.total)} strong />
              {order.savings > 0 && <Row label="Saved on product discounts" value={money(order.savings)} />}
            </dl>
          </Panel>
          {canShip && <ShipmentSection key={`${order.id}${order.shipment?.status ?? 'none'}`} order={order} storeId={storeId} onChanged={onChanged} />}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Payment">
            <ul role="list" className="flex flex-col gap-1.5 text-sm">
              {order.payments.map((p, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span>
                    {METHOD_LABEL[p.method]}
                    {p.status === 'refunded' && ' (refunded)'}
                    {unpaid && ' (not paid yet)'}
                  </span>
                  <span className="tabular-nums">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
            {unpaid && (
              <Link to="/admin/payments" className={buttonStyles({ className: 'mt-4 w-full' })}>
                {order.payments[0]?.method === 'cod' ? 'Record the cash' : 'Check the transfer'}
              </Link>
            )}
            {refund && (
              <p className="mt-3 text-sm text-text-secondary">
                Refunded {formatDateTime(refund.createdAt)}
                {refund.reason ? `: ${refund.reason}` : ''}
                {refund.restocked ? '. Items returned to stock.' : '. Items not returned to stock.'}
              </p>
            )}
          </Panel>

          <Panel title="Customer">
            <div className="flex flex-col gap-0.5 break-words text-sm">
              {name && <span className="font-medium">{name}</span>}
              {email && <a href={`mailto:${email}`} className="underline underline-offset-2">{email}</a>}
              {!name && !email && <span className="text-text-secondary">Guest</span>}
            </div>
            {address && (
              <address className="mt-4 flex flex-col gap-0.5 text-sm not-italic text-text-secondary">
                <span className="font-medium text-text">Deliver to</span>
                {order.shippingName && <span>{order.shippingName}</span>}
                <span>{[address.line1, address.line2].filter(Boolean).join(', ')}</span>
                <span>{[address.city, address.state, address.postalCode].filter(Boolean).join(', ')}</span>
                <span>{address.country}</span>
              </address>
            )}
          </Panel>
        </div>
      </div>

      <Dialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel order #${order.orderNumber}?`}>
        <div className="flex flex-col gap-5">
          <p className="text-text-secondary">
            The customer is refunded {money(order.total)} and the items go back in stock. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelOpen(false)} disabled={busy}>Keep order</Button>
            <Button variant="danger" onClick={() => void cancel()} loading={busy}>Cancel and refund</Button>
          </div>
        </div>
      </Dialog>

      {refundOpen && (
        <RefundDialog
          order={order}
          storeId={storeId}
          open
          onClose={() => setRefundOpen(false)}
          onRefunded={(o) => {
            setRefundOpen(false)
            onChanged(o)
          }}
        />
      )}
    </div>
  )
}

function OrderContent() {
  const { activeStore } = useAuth()
  const { orderId = '' } = useParams()
  const storeId = activeStore?.id
  const [order, setOrder] = useState<Order | null>(null)
  const [failure, setFailure] = useState<{ missing: boolean; message: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setOrder(null)
    setFailure(null)
    ordersApi
      .get(storeId, orderId)
      .then((o) => current && setOrder(o))
      .catch((e) => current && setFailure({ missing: e instanceof ApiError && e.status === 404, message: errorMessage(e, 'Could not load this order.') }))
    return () => {
      current = false
    }
  }, [storeId, orderId, attempt])

  if (!activeStore || !storeId) return <p className="text-text-secondary">No store found for this account yet.</p>
  if (failure?.missing) {
    return (
      <div className="flex flex-col gap-2">
        <PageHeader title="Order not found" />
        <p className="text-text-secondary">This store has no order at this address.</p>
      </div>
    )
  }
  if (failure) return <LoadError message={failure.message} onRetry={() => setAttempt((n) => n + 1)} />
  if (!order) return <div className="flex justify-center py-16"><Spinner label="Loading order" /></div>
  return <OrderView order={order} storeId={storeId} mayRefund={can(activeStore, 'refunds')} onChanged={setOrder} />
}

/** One order, at its own address. */
export function OrderPage() {
  return (
    <NeedsPermission permission="orders_write" title="Order" what="Orders need the Orders permission">
      <OrderContent />
    </NeedsPermission>
  )
}
