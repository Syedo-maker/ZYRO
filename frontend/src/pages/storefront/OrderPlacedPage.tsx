import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { ShopBackLink } from '../../components/nav/ShopBackLink'
import { ReceiptForm } from '../../components/storefront/ReceiptForm'
import { Alert } from '../../components/ui/Alert'
import { buttonStyles } from '../../components/ui/Button'
import { paymentsApi } from '../../lib/paymentsApi'
import { formatMoney } from '../../lib/format'
import { usePageMeta } from '../../lib/pageMeta'

/**
 * After a cash-on-delivery or bank-transfer order is placed (Part E). Cash on delivery just needs
 * confirming. A transfer needs the receipt, so this is where the shopper uploads it; they are told
 * it is waiting to be checked, and later whether it was accepted, but never the checks themselves.
 */
export function OrderPlacedPage() {
  const store = useStore()
  usePageMeta({ title: `Order placed | ${store.name}`, description: `Your order at ${store.name}.`, robots: 'noindex' })
  const { reload } = useCart()
  const [params] = useSearchParams()
  const orderId = params.get('order') ?? ''
  const method = params.get('method') ?? 'cod'
  const track = params.get('track')
  // What the shopper saved on the products' own discounts, handed over by checkout (gone after a reload).
  const saved = useLocation().state as { savings?: number; currency?: string } | null

  const [status, setStatus] = useState<{ status: string; reason?: string | null } | null>(null)
  const refreshed = useRef(false)

  useEffect(() => {
    // The order already took the items, so the cart badge should empty.
    if (!refreshed.current) {
      refreshed.current = true
      void reload()
    }
    if (method === 'bank_transfer' && orderId) {
      paymentsApi.proofStatus(store.id, orderId).then(setStatus).catch(() => setStatus(null))
    }
  }, [store.id, orderId, method, reload])

  const keepShopping = (
    <Link to={`/store/${store.id}/products`} className="text-sm font-semibold text-brand-ink hover:text-brand-ink-hover">
      Keep shopping
    </Link>
  )

  if (!orderId) {
    return (
      <div className="flex flex-col gap-4">
        <ShopBackLink className="-mb-2" />
        <h1 className="title">Order placed</h1>
        {keepShopping}
      </div>
    )
  }

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <ShopBackLink className="-mb-3" />
      <div className="brand-block flex min-h-52 flex-col justify-between gap-6 rounded-3xl p-6 sm:p-8">
        <h1 className="title">Thank you, your order is placed</h1>
        {saved?.savings && saved.currency ? <p className="font-semibold">You saved {formatMoney(saved.savings, saved.currency)} on this order.</p> : null}
      </div>

      {method === 'cod' ? (
        <Alert tone="success">Pay the courier in cash when your parcel arrives. The shop will be in touch to arrange delivery.</Alert>
      ) : status && status.status !== 'none' ? (
        <>
          {status.status === 'pending' && <Alert tone="info">Your receipt has been sent to the shop. They will check it and confirm your order.</Alert>}
          {status.status === 'accepted' && <Alert tone="success">The shop has confirmed your payment. Your order is on its way.</Alert>}
          {status.status === 'rejected' && (
            <Alert>
              The shop could not accept that receipt{status.reason ? `: ${status.reason}` : '.'} Please contact them, or place the order again.
            </Alert>
          )}
        </>
      ) : (
        <section aria-label="Send your receipt" className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-base font-semibold">Send your receipt</h2>
          <p className="text-sm text-text-secondary">Transfer the money using the details the shop gave you, then send a screenshot so they can confirm your order.</p>
          <ReceiptForm storeId={store.id} orderId={orderId} onSent={async () => setStatus(await paymentsApi.proofStatus(store.id, orderId))} />
        </section>
      )}

      <div className="flex flex-wrap items-center gap-5">
        {track && <Link to={`/track/${encodeURIComponent(track)}`} className={buttonStyles({ variant: 'secondary' })}>Track your order</Link>}
        {keepShopping}
      </div>
    </div>
  )
}
