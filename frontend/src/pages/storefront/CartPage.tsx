import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShopBackLink } from '../../components/nav/ShopBackLink'
import { buttonStyles } from '../../components/ui/Button'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { Spinner } from '../../components/ui/Spinner'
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
      <div className="flex flex-col gap-4">
      <ShopBackLink />
      <div className="rounded-2xl border border-border bg-surface px-6 py-16 text-center">
        <h1 className="title">Your cart is empty</h1>
        <p className="mt-2 text-sm text-text-secondary">Add something you like and it will show up here.</p>
        <Link
          to={`/store/${store.slug}`}
          className={buttonStyles({ className: 'mt-6' })}
        >
          Continue shopping
        </Link>
      </div>
      </div>
    )
  }

  const hasStockProblem = cart.items.some((i) => i.quantity > i.availableStock)

  return (
    <div className="flex flex-col gap-6">
      <ShopBackLink className="-mb-3" />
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

        <aside className="flex w-full flex-col gap-4 brand-block rounded-3xl p-6 sm:p-8 lg:sticky lg:top-6 lg:w-96" aria-label="Order summary">
          <h2 className="text-base font-bold">Order summary</h2>

          <div className="h-px bg-border" />
          <div className="flex items-baseline justify-between text-sm text-text-secondary">
            <span>Subtotal</span>
            <span className="font-serif text-4xl leading-none text-text">{formatMoney(cart.subtotal, cart.currency)}</span>
          </div>
          {areas && <p className="text-sm">{deliverySummary(areas, (n) => formatMoney(n, cart.currency))}</p>}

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
          <Link to={`/store/${store.slug}`} className="text-center text-sm font-semibold text-brand-ink hover:text-brand-ink-hover">
            Continue shopping
          </Link>
        </aside>
      </div>
    </div>
  )
}
