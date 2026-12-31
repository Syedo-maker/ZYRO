import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BAR, FRAME } from '../components/frame/frame'
import { ShopFooter } from '../components/frame/ShopFooter'
import { ZyroBar } from '../components/frame/ZyroBar'
import { WhatsAppButton } from '../components/WhatsAppButton'
import { PayToDetails } from '../components/storefront/PayToDetails'
import { ReceiptForm } from '../components/storefront/ReceiptForm'
import { Alert } from '../components/ui/Alert'
import { Button, buttonStyles } from '../components/ui/Button'
import { FIELD } from '../components/ui/Input'
import { LoadError } from '../components/ui/RequestStates'
import { Spinner } from '../components/ui/Spinner'
import { ApiError } from '../lib/apiClient'
import { trackingApi } from '../lib/customersApi'
import { deliveryDays } from '../lib/delivery'
import { formatDate, formatMoney } from '../lib/format'
import { itemsText } from '../lib/orderHistory'
import { errorMessage } from '../lib/ordersApi'
import { usePageMeta } from '../lib/pageMeta'
import type { ReturnStatus } from '../types/commerce'
import type { TrackedOrder } from '../types/customers'

/** Where the order is, in one sentence. */
function headline(o: TrackedOrder): string {
  if (o.status === 'cancelled') return 'Cancelled'
  if (o.status === 'refunded') return 'Refunded'
  if (o.fulfilment === 'delivered') return 'Delivered'
  if (o.fulfilment === 'shipped') return 'On its way'
  if (o.fulfilment === 'partial') return 'Part of your order is on its way'
  if (o.fulfilment === 'not_needed') return 'Complete'
  if (o.payTo || (o.paymentStatus === 'unpaid' && o.paymentMethod !== 'cod')) return o.receipt?.status === 'pending' ? 'The shop is checking your payment' : 'Waiting for your payment'
  return 'The shop is preparing your order'
}

const RETURN_TEXT: Record<ReturnStatus, string> = {
  requested: 'The shop has your request and will answer it.',
  approved: 'The shop accepted your return.',
  declined: 'The shop did not accept your return.',
  closed: 'Your return is complete.',
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function ReturnForm({ order, token, onSent, onClose }: { order: TrackedOrder; token: string; onSent: (o: TrackedOrder) => void; onClose: () => void }) {
  const items = order.items.filter((i) => i.returnable > 0)
  const [chosen, setChosen] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, items.length === 1 ? '1' : '0'])))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const picked = items.map((i) => ({ orderItemId: i.id, quantity: Math.floor(Number(chosen[i.id]) || 0) })).filter((i) => i.quantity > 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onSent(await trackingApi.requestReturn(token, { items: picked, reason: reason.trim() }))
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 text-sm">
      {items.map((i) => (
        <div key={i.id} className="flex items-center gap-3">
          <label htmlFor={`return-${i.id}`} className="min-w-0 flex-1 break-words">{i.title}</label>
          <input id={`return-${i.id}`} type="number" inputMode="numeric" min={0} max={i.returnable} value={chosen[i.id]} onChange={(e) => setChosen({ ...chosen, [i.id]: e.target.value })} className={`h-11 w-20 border-border-input text-right tabular-nums ${FIELD}`} />
          <span className="w-10 text-text-secondary tabular-nums">of {i.returnable}</span>
        </div>
      ))}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="return-reason" className="font-medium">Why are you returning it?</label>
        <textarea id="return-reason" rows={3} minLength={3} maxLength={1000} required value={reason} onChange={(e) => setReason(e.target.value)} className={`border-border-input py-2.5 ${FIELD}`} />
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} disabled={picked.length === 0 || reason.trim().length < 3}>Send return request</Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Close</Button>
      </div>
    </form>
  )
}

function Tracked({ order, token, onChanged, reload }: { order: TrackedOrder; token: string; onChanged: (o: TrackedOrder) => void; reload: () => Promise<void> }) {
  const [returning, setReturning] = useState(false)
  const money = (n: number) => formatMoney(n, order.currency)
  const { shop } = order
  const openReturn = order.returnRequests.some((r) => r.status === 'requested' || r.status === 'approved')
  const canReturn = !openReturn && order.items.some((i) => i.returnable > 0)
  const totals = ([['Subtotal', order.subtotal], ['Discount', -order.discountAmount], ['Delivery', order.shippingAmount], [order.taxIncluded ? 'Tax included' : 'Tax', order.taxAmount]] as const).filter(([label, v]) => v !== 0 || label === 'Subtotal')

  const days = ['pending', 'paid'].includes(order.status) && order.fulfilment !== 'delivered' && order.fulfilment !== 'not_needed' ? deliveryDays({ minDays: order.deliveryMinDays, maxDays: order.deliveryMaxDays })?.toLowerCase() : null

  return (
    <>
      <div className="brand-block flex min-h-52 flex-col justify-between gap-6 rounded-3xl p-6 sm:p-8">
        <h1 className="title">{headline(order)}</h1>
        <p className="text-text-secondary">Order #{order.orderNumber}, {formatDate(order.placedAt)}{order.city ? `, to ${order.name ? `${order.name} in ` : ''}${order.city}` : ''}{days && `. Delivery: ${days}.`}</p>
      </div>

      {order.payTo && (
        <Section title={`Send ${money(order.total)} by bank transfer`}>
          <PayToDetails payTo={order.payTo} />
          {order.receipt?.status === 'pending' ? (
            <Alert tone="info">Your receipt is with the shop.</Alert>
          ) : (
            <div className="flex flex-col gap-4 border-t border-border pt-5">
              {order.receipt?.status === 'rejected' && <Alert>The shop could not accept your last receipt{order.receipt.reason ? `: ${order.receipt.reason}` : '.'} Send another one.</Alert>}
              <h3 className="text-sm font-semibold">Send your receipt</h3>
              <ReceiptForm storeId={order.storeId} orderId={order.orderId} onSent={reload} />
            </div>
          )}
        </Section>
      )}

      {order.shipments.length > 0 && (
        <Section title={order.shipments.length > 1 ? 'Parcels' : 'Parcel'}>
          <ul role="list" className="flex flex-col divide-y divide-border text-sm">
            {order.shipments.map((s) => (
              <li key={s.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <span className="font-medium">
                  {s.status === 'delivered' ? 'Delivered' : s.status === 'shipped' ? 'Shipped' : 'Being packed'}
                  {(s.deliveredAt ?? s.shippedAt) && ` ${formatDate((s.deliveredAt ?? s.shippedAt)!)}`}
                </span>
                <span className="break-words text-text-secondary">{itemsText(s.items)}</span>
                {(s.carrier || s.trackingNumber) && <span className="break-words">{s.carrier}{s.carrier && s.trackingNumber && ', '}{s.trackingNumber && <>tracking number <span className="select-all font-medium">{s.trackingNumber}</span></>}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {order.returnRequests.length > 0 && (
        <Section title="Your return">
          <ul role="list" className="flex flex-col divide-y divide-border text-sm">
            {order.returnRequests.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <span className="font-medium">{RETURN_TEXT[r.status]}</span>
                <span className="break-words text-text-secondary">{itemsText(r.items)}</span>
                {r.reply && <span className="whitespace-pre-line break-words">{shop.name}: {r.reply}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Items">
        <ul role="list" className="flex flex-col gap-3 text-sm">
          {order.items.map((i) => (
            <li key={i.id} className="flex gap-4">
              <span className="min-w-0 flex-1 break-words">{i.title}</span>
              <span className="text-text-secondary tabular-nums">× {i.quantity}</span>
              <span className="min-w-20 text-right tabular-nums">{money(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-5 flex flex-col gap-2 border-t border-border pt-4 text-sm">
          {totals.map(([label, v]) => (
            <div key={label} className="flex justify-between gap-4"><dt className="text-text-secondary">{label}</dt><dd className="tabular-nums">{v < 0 ? `−${money(-v)}` : money(v)}</dd></div>
          ))}
          <div className="flex justify-between gap-4 border-t border-border pt-3 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(order.total)}</dd></div>
          {order.refundedAmount > 0 && <div className="flex justify-between gap-4"><dt className="text-text-secondary">Refunded</dt><dd className="tabular-nums">{money(order.refundedAmount)}</dd></div>}
          {order.paymentStatus === 'unpaid' && order.paymentMethod === 'cod' && order.status === 'pending' && <p className="pt-1">Pay the courier in cash.</p>}
        </dl>
      </Section>

      {returning ? (
        <Section title="Return items">
          <ReturnForm order={order} token={token} onSent={(o) => { setReturning(false); onChanged(o) }} onClose={() => setReturning(false)} />
        </Section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {canReturn && !returning && <Button variant="secondary" onClick={() => setReturning(true)}>Return items</Button>}
        <WhatsAppButton phone={shop.contactPhone} message={`Hello, this is about my order #${order.orderNumber}.`} />
        {shop.contactEmail && <a href={`mailto:${shop.contactEmail}?subject=${encodeURIComponent(`Order #${order.orderNumber}`)}`} className={buttonStyles({ variant: 'secondary' })}>Email the shop</a>}
        {shop.contactPhone && <a href={`tel:${shop.contactPhone.replace(/[^\d+]/g, '')}`} className={buttonStyles({ variant: 'secondary' })}>Call the shop</a>}
      </div>
    </>
  )
}

/** Where an order is, for anyone holding its link. No account needed; the token in the address is the key. */
export function TrackOrderPage() {
  const { token = '' } = useParams()
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [failure, setFailure] = useState<{ missing: boolean; message: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  usePageMeta({ title: order ? `Order #${order.orderNumber} | ${order.shop.name}` : 'Your order', description: 'Where your order is.', robots: 'noindex' })

  useEffect(() => {
    let current = true
    setFailure(null)
    trackingApi
      .get(token)
      .then((o) => current && setOrder(o))
      .catch((e) => current && setFailure({ missing: e instanceof ApiError && e.status === 404, message: errorMessage(e, 'Could not load your order.') }))
    return () => {
      current = false
    }
  }, [token, attempt])

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <ZyroBar storeId={order?.storeId} />
      <header className="border-b border-border bg-surface print:hidden">
        <div className={BAR}>
          {order && <Link to={`/store/${order.storeId}`} className="inline-flex min-h-11 min-w-0 items-center font-display text-xl font-extrabold tracking-tight sm:text-2xl"><span className="truncate">{order.shop.name}</span></Link>}
        </div>
      </header>
      <main className={`${FRAME} flex-1 py-6 lg:py-8`}>
        <div className="flex max-w-3xl flex-col gap-5">
        {failure?.missing ? (
          <>
            <h1 className="title">Order not found</h1>
            <p className="text-text-secondary">Check that you opened the whole link, or ask the shop to send it again.</p>
          </>
        ) : failure ? (
          <LoadError message={failure.message} onRetry={() => setAttempt((n) => n + 1)} />
        ) : !order ? (
          <div className="flex justify-center py-16"><Spinner label="Loading your order" /></div>
        ) : (
          <Tracked order={order} token={token} onChanged={setOrder} reload={async () => setOrder(await trackingApi.get(token))} />
        )}
        </div>
      </main>
      {order && <ShopFooter store={{ name: order.shop.name, slug: order.storeId }} look="minimal" />}
    </div>
  )
}
