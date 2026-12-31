import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { MerchantStatusBadge } from '../../components/OrderStatusBadge'
import { WhatsAppButton } from '../../components/WhatsAppButton'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { TagsPanel } from '../../components/page/TagsPanel'
import { Alert } from '../../components/ui/Alert'
import { Button, buttonStyles, rowActionStyles } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useToast } from '../../components/ui/useToast'
import { ApiError } from '../../lib/apiClient'
import { countryName, formatDateTime, formatMoney } from '../../lib/format'
import { METHOD_LABEL, canShip } from '../../lib/orderStatus'
import { deliveryChosen } from '../../lib/delivery'
import { errorMessage, ordersApi } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import { trackingLink } from '../../lib/whatsapp'
import type { OrderDetail, ReturnRequest } from '../../types/commerce'
import { NeedsPermission } from './NeedsPermission'
import { HistoryPanel } from './order/HistoryPanel'
import { RefundDialog } from './order/RefundDialog'
import { ReturnRequestCard } from './order/ReturnRequestCard'
import { ShippingPanel } from './order/ShippingPanel'

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-border pt-3 text-base font-semibold' : 'text-sm'}`}>
      <dt className={strong ? '' : 'text-text-secondary'}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  )
}

function OrderView({ order, storeId, storeName, mayRefund, onChanged }: { order: OrderDetail; storeId: string; storeName: string; mayRefund: boolean; onChanged: (order: OrderDetail) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  // Returns links here with ?refund=<return>, to open the refund with its items chosen.
  const [params, setParams] = useSearchParams()
  const [refundOpen, setRefundOpen] = useState<true | ReturnRequest | null>(() => order.returnRequests.find((r) => r.id === params.get('refund') && r.status === 'approved') ?? null)
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])
  const toast = useToast()

  useEffect(() => {
    ordersApi.tags(storeId).then((r) => setTagSuggestions(r.tags)).catch(() => undefined) // only suggestions
  }, [storeId])

  const money = (n: number) => formatMoney(n, order.currency)
  const name = order.customer?.name ?? order.shippingName
  const email = order.customer?.email ?? order.guestEmail
  const address = order.shippingAddress
  const phone = address?.phone ?? order.customer?.phone
  const unpaid = order.status === 'pending'
  const cash = order.payments[0]?.method === 'cod'
  const online = order.channel === 'online'
  const unsent = online && order.fulfilment === 'unshipped'
  const stuck = Boolean(order.refundInProgress)
  // Cancelling a paid order refunds it, so that needs the Refunds permission; the server checks again.
  const canCancel = !stuck && unsent && (unpaid || (mayRefund && order.status === 'paid'))
  const canRefund =
    mayRefund && !stuck && ['paid', 'fulfilled', 'completed'].includes(order.status) && order.refundedAmount < order.paidAmount &&
    // Part of a counter sale came back at the register, so the rest is returned there too.
    (online || order.refundedAmount === 0)
  const openReturns = order.returnRequests.filter((r) => r.status === 'requested' || r.status === 'approved')

  async function run(action: () => Promise<OrderDetail>, done?: string) {
    setBusy(true)
    setError(null)
    try {
      onChanged(await action())
      if (done) toast.success(done)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const reload = () => run(() => ordersApi.get(storeId, order.id))
  function closeRefund() {
    setRefundOpen(null)
    if (params.has('refund')) setParams({}, { replace: true })
  }

  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title={`Order #${order.orderNumber}`} badge={<MerchantStatusBadge order={order} />}>
        {online && <Link to={`/admin/orders/packing-slips?ids=${order.id}`} className={buttonStyles({ variant: 'secondary' })}>Print packing slip</Link>}
        {canCancel && <Button variant="secondary" disabled={busy} onClick={() => setCancelOpen(true)}>Cancel order</Button>}
        {canRefund && <Button variant="secondary" disabled={busy} onClick={() => setRefundOpen(true)}>Refund</Button>}
      </PageHeader>
      <p className="-mt-3 text-sm text-text-secondary">
        {online ? 'Online' : 'In-store'}, {formatDateTime(order.createdAt)}
      </p>
      {error && <Alert>{error}</Alert>}
      {order.refundInProgress && (
        <Alert>
          <p>The card provider did not confirm a refund of {money(order.refundInProgress.amount)}. Finish it before doing anything else with this order. The customer is not paid twice.</p>
          {mayRefund && <Button variant="danger" size="sm" className="mt-3" loading={busy} onClick={() => void run(() => ordersApi.resumeRefund(storeId, order.id), 'Refund finished.')}>Finish refund</Button>}
        </Alert>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {openReturns.map((r) => (
            <Panel key={r.id} title="Return request">
              <ReturnRequestCard request={r} storeId={storeId} onDecided={() => void reload()} refund={mayRefund && <Button size="sm" onClick={() => setRefundOpen(r)}>Refund items</Button>} />
            </Panel>
          ))}
          <ShippingPanel order={order} storeId={storeId} onChanged={onChanged} />
          <Panel title="Items">
            <ul role="list" className="flex flex-col gap-3 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-4">
                  <span className="min-w-0 flex-1 break-words">
                    {item.productTitleSnapshot}
                    {item.returnedQuantity > 0 && <span className="block text-text-secondary">{item.returnedQuantity} refunded</span>}
                  </span>
                  <span className="text-text-secondary tabular-nums">× {item.quantity}</span>
                  <span className="min-w-20 text-right tabular-nums">{money(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-5 flex flex-col gap-2 border-t border-border pt-4">
              <Row label="Subtotal" value={money(order.subtotal)} />
              {order.discountAmount > 0 && <Row label={order.discountCode ? `Discount (${order.discountCode})` : 'Discount'} value={`−${money(order.discountAmount)}`} />}
              {online && <Row label={deliveryChosen(order) ? `Delivery (${deliveryChosen(order)})` : 'Delivery'} value={money(order.shippingAmount)} />}
              {order.taxAmount > 0 && <Row label={order.taxIncluded ? 'Tax included' : 'Tax'} value={money(order.taxAmount)} />}
              <Row label="Total" value={money(order.total)} strong />
              {order.savings > 0 && <Row label="Saved on product discounts" value={money(order.savings)} />}
            </dl>
          </Panel>
          <HistoryPanel order={order} storeId={storeId} money={money} onChanged={onChanged} />
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Payment">
            <dl className="flex flex-col gap-1.5 text-sm">
              {order.payments.map((p) => (
                <Row key={p.id} label={`${METHOD_LABEL[p.method]}${unpaid ? ' (not paid yet)' : p.status === 'failed' ? ' (not paid)' : ''}`} value={money(p.amount)} />
              ))}
              {order.refunds.map((r) => (
                <Row key={r.id} label={`Refunded ${formatDateTime(r.createdAt)}${r.reason ? `: ${r.reason}` : ''}`} value={`−${money(r.amount)}`} />
              ))}
              {(order.returns ?? []).map((r) => <Row key={r.id} label="Returned at the register" value={`−${money(r.amount)}`} />)}
            </dl>
            {unpaid && (
              <Link to="/admin/payments" className={buttonStyles({ variant: canShip(order) ? 'secondary' : 'primary', className: 'mt-4 w-full' })}>
                {cash ? 'Record the cash' : 'Check the transfer'}
              </Link>
            )}
          </Panel>

          <Panel title="Customer" action={order.customerId && <Link to={`/admin/customers/${order.customerId}`} className={rowActionStyles()}>View customer</Link>}>
            <div className="flex flex-col gap-0.5 break-words text-sm">
              {name && <span className="font-medium">{name}</span>}
              {email && <a href={`mailto:${email}`} className="underline underline-offset-2">{email}</a>}
              {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="underline underline-offset-2">{phone}</a>}
              {!name && !email && !phone && <span className="text-text-secondary">No details</span>}
            </div>
            {address && (
              <address className="mt-4 flex flex-col gap-0.5 break-words text-sm not-italic text-text-secondary">
                <span className="font-medium text-text">Deliver to</span>
                {order.shippingName && order.shippingName !== name && <span>{order.shippingName}</span>}
                <span>{[address.line1, address.line2].filter(Boolean).join(', ')}</span>
                <span>{[address.city, address.state, address.postalCode].filter(Boolean).join(', ')}</span>
                <span>{address.country && countryName(address.country)}</span>
              </address>
            )}
            {online && (
              <div className="mt-4 flex flex-col gap-2">
                <WhatsAppButton phone={phone} country={address?.country} message={`Hello${name ? ` ${name}` : ''}, this is ${storeName} about your order #${order.orderNumber}. You can follow it here: ${trackingLink(order.trackingToken)}`} />
                <a href={trackingLink(order.trackingToken)} target="_blank" rel="noreferrer" className={buttonStyles({ variant: 'secondary' })}>Open tracking page</a>
              </div>
            )}
          </Panel>

          <TagsPanel tags={order.tags ?? []} suggestions={tagSuggestions} onSave={(tags) => run(() => ordersApi.setTags(storeId, order.id, tags))} />
        </div>
      </div>

      <Dialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel order #${order.orderNumber}?`}>
        <div className="flex flex-col gap-5">
          <p className="text-text-secondary">
            {unpaid ? 'The items go back in stock.' : `The customer is refunded ${money(order.paidAmount - order.refundedAmount)} and the items go back in stock.`} This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelOpen(false)} disabled={busy}>Keep order</Button>
            <Button variant="danger" onClick={() => void run(() => ordersApi.cancel(storeId, order.id), 'Order cancelled.').then(() => setCancelOpen(false))} loading={busy}>
              {unpaid ? 'Cancel order' : 'Cancel and refund'}
            </Button>
          </div>
        </div>
      </Dialog>

      {refundOpen && (
        <RefundDialog
          order={order}
          storeId={storeId}
          forReturn={refundOpen === true ? undefined : refundOpen}
          onClose={() => {
            closeRefund()
            void reload() // a card refund that got no answer leaves the order waiting for it
          }}
          onRefunded={(o) => {
            closeRefund()
            onChanged(o)
            toast.success('Refund recorded.')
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
  const [order, setOrder] = useState<OrderDetail | null>(null)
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
  return <OrderView order={order} storeId={storeId} storeName={activeStore.name} mayRefund={can(activeStore, 'refunds')} onChanged={setOrder} />
}

/** One order, at its own address. */
export function OrderPage() {
  return (
    <NeedsPermission permission="orders_write" title="Order" what="Orders need the Orders permission">
      <OrderContent />
    </NeedsPermission>
  )
}
