import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { Spinner } from '../../components/ui/Spinner'
import { checkoutApi } from '../../lib/storefrontApi'
import type { Quote } from '../../types/commerce'
import { deliverySummary } from '../../lib/delivery'
import { useDeliveryAreas } from '../../lib/useDeliveryAreas'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { CartItemRow } from './CartItemRow'
import { usePageMeta } from '../../lib/pageMeta'

export function CartPage() {
  const store = useStore()
  usePageMeta({ title: `Cart | ${store.name}`, description: `Your cart at ${store.name}.`, robots: 'noindex' })
  const { cart, isLoading, setQuantity, remove } = useCart()
  const areas = useDeliveryAreas(store.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** What the shop's automatic discount takes off this cart, if it has one. */
  const [quote, setQuote] = useState<Quote | null>(null)

  useEffect(() => {
    if (!cart || cart.items.length === 0) return
    let cancelled = false
    checkoutApi.quote(store.id, {}).then((q) => !cancelled && setQuote(q)).catch(() => !cancelled && setQuote(null)) // the checkout says what is wrong
    return () => {
      cancelled = true
    }
  }, [cart, store.id])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (isLoading) return <Spinner label="Loading your cart" />

  if (!cart || cart.items.length === 0) {
    return (
      <div className="rounded-3xl border border-border bg-surface px-6 py-16 text-center">
        <h1 className="title">Your cart is empty</h1>
        <p className="mt-2 text-sm text-text-secondary">Add something you like and it will show up here.</p>
        <Link
          to={`/store/${store.slug}`}
          className={buttonStyles({ className: 'mt-6' })}
        >
          Continue shopping
        </Link>
      </div>
    )
  }

  const hasStockProblem = cart.items.some((i) => i.quantity > i.availableStock)

  return (
    <div className="flex flex-col gap-6">
      <h1 className="title">Your cart</h1>
      {error && <Alert>{error}</Alert>}

      <div className="flex flex-col items-start gap-8 lg:flex-row">
        <ul className="flex w-full flex-1 flex-col gap-4">
          {cart.items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              currency={cart.currency}
              busy={busy}
              onSetQuantity={(q) => void run(() => setQuantity(item.id, q))}
              onRemove={() => void run(() => remove(item.id))}
            />
          ))}
        </ul>

        <aside className="flex w-full flex-col gap-4 brand-block rounded-3xl p-6 sm:p-8 lg:sticky lg:top-24 lg:w-96" aria-label="Order summary">
          <h2 className="text-base font-bold">Order summary</h2>

          <div className="h-px bg-border" />
          {quote?.discount && (
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span>{quote.discount.code}</span>
              <span className="font-semibold tabular-nums">{quote.discount.type === 'free_shipping' ? 'Free delivery' : `-${formatMoney(quote.discountAmount, cart.currency)}`}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between text-sm text-text-secondary">
            <span>Subtotal</span>
            <span className="font-serif text-4xl leading-none text-text">{formatMoney(cart.subtotal - (quote?.discountAmount ?? 0), cart.currency)}</span>
          </div>
          {areas && quote?.discount?.type !== 'free_shipping' && <p className="text-sm">{deliverySummary(areas, (n) => formatMoney(n, cart.currency))}</p>}

          {hasStockProblem ? (
            <p className="text-xs font-semibold text-danger">Fix the items marked above to continue.</p>
          ) : (
            <Link
              to={`/store/${store.slug}/checkout`}
              className={buttonStyles({ size: 'lg', className: 'text-sm' })}
            >
              Check out
            </Link>
          )}
        </aside>
      </div>
    </div>
  )
}
