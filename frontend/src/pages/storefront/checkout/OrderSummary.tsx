import type { ReactNode } from 'react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Spinner } from '../../../components/ui/Spinner'
import { ProductPhoto } from '../../../components/storefront/ProductPhoto'
import { deliveryDays } from '../../../lib/delivery'
import { formatMoney } from '../../../lib/format'
import type { Cart, Quote } from '../../../types/commerce'

function Row({ label, value }: { label: ReactNode; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="shrink-0 font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

/** What is being bought and what it comes to, with the one button that buys it (`children`). */
export function OrderSummary({ cart, quote, updating, code, codeError, onApplyCode, onRemoveCode, children }: {
  cart: Cart
  quote: Quote | null
  updating: boolean
  code?: string
  codeError: string | null
  /** Answers whether the code was taken. */
  onApplyCode: (code: string) => Promise<boolean>
  onRemoveCode: () => void
  children: ReactNode
}) {
  const [typed, setTyped] = useState('')
  const [applying, setApplying] = useState(false)

  async function apply(e: React.FormEvent) {
    e.preventDefault()
    if (!typed.trim()) return
    setApplying(true)
    if (await onApplyCode(typed.trim())) setTyped('')
    setApplying(false)
  }

  const chosen = quote?.delivery.options.find((o) => o.id === quote.delivery.chosenId)
  const days = chosen && deliveryDays(chosen)
  const free = quote !== null && quote.delivery.delivers && quote.shippingAmount === 0 && (chosen !== undefined || quote.delivery.options.length === 0)

  return (
    <aside className="brand-block flex w-full flex-col gap-5 rounded-3xl p-6 sm:p-8 lg:sticky lg:top-6 lg:w-96" aria-label="Order summary">
      <ul className="flex flex-col gap-3">
        {cart.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 text-sm">
            <div className="@container h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-subtle">
              <ProductPhoto small src={item.imageUrl} title={item.title} />
            </div>
            <span className="min-w-0 flex-1 break-words">{item.title} × {item.quantity}</span>
            <span className="font-semibold tabular-nums">{formatMoney(item.lineTotal, cart.currency)}</span>
          </li>
        ))}
      </ul>

      {code ? (
        <p className="flex items-center justify-between gap-3 text-sm">
          <span>Code {quote?.discount?.code ?? code.toUpperCase()} applied</span>
          <button type="button" onClick={onRemoveCode} className="min-h-8 font-semibold underline underline-offset-4" aria-label="Remove discount code">Remove</button>
        </p>
      ) : (
        <form onSubmit={(e) => void apply(e)} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Input id="discount-code" label="Discount code" maxLength={30} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} error={codeError ?? undefined} />
          </div>
          <Button type="submit" variant="secondary" loading={applying} className="mt-[26px] shrink-0">Apply</Button>
        </form>
      )}

      {quote ? (
        <div aria-live="polite" aria-busy={updating} className={updating ? 'opacity-60' : ''}>
          <dl className="flex flex-col gap-2.5 border-t border-border pt-5">
            <Row label="Subtotal" value={formatMoney(quote.subtotal, quote.currency)} />
            {quote.discountAmount > 0 && <Row label={quote.discount?.automatic ? quote.discount.code : 'Discount'} value={`-${formatMoney(quote.discountAmount, quote.currency)}`} />}
            <Row
              label={days ? `Delivery, ${days.toLowerCase()}` : 'Delivery'}
              value={free ? 'Free' : chosen ? formatMoney(quote.shippingAmount, quote.currency) : quote.delivery.delivers ? 'Enter your city' : 'Not available'}
            />
            {quote.taxAmount > 0 && <Row label={quote.taxIncluded ? 'Tax included' : 'Tax'} value={formatMoney(quote.taxAmount, quote.currency)} />}
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-5">
              <dt className="text-lg font-bold">Total</dt>
              <dd className="font-serif text-5xl leading-none tracking-tight">{formatMoney(quote.total, quote.currency)}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <Spinner label="Working out the total" />
      )}
      {children}
    </aside>
  )
}
