import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ShopBackLink } from '../../components/nav/ShopBackLink'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { checkoutApi, storefrontApi } from '../../lib/storefrontApi'
import type { Quote, ShippingZone } from '../../types/commerce'
import { LocalPaymentSection, emptyDelivery, type DeliveryDetails, type PayMethod } from './LocalPaymentSection'
import { usePageMeta } from '../../lib/pageMeta'

function TotalsRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? 'pt-1 text-lg font-bold' : 'text-sm text-text-secondary'}`}>
      <span>{label}</span>
      <span className={strong ? 'font-serif text-5xl font-normal leading-none tracking-tight' : 'font-semibold text-text'}>{value}</span>
    </div>
  )
}

export function CheckoutPage() {
  const store = useStore()
  usePageMeta({ title: `Checkout | ${store.name}`, description: `Checkout at ${store.name}.`, robots: 'noindex' })
  const { cart, isLoading: cartLoading } = useCart()
  const [zones, setZones] = useState<ShippingZone[] | null>(null)
  const [zoneId, setZoneId] = useState<string | undefined>()
  const [quote, setQuote] = useState<Quote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const [paying, setPaying] = useState(false)
  // A discount code the shopper has typed and the server accepted; it stays until they remove it.
  const [codeInput, setCodeInput] = useState('')
  const [code, setCode] = useState<string | undefined>()
  const [codeError, setCodeError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    let cancelled = false
    storefrontApi
      .listShippingZones(store.id)
      .then((z) => {
        if (cancelled) return
        setZones(z)
        setZoneId(z[0]?.id)
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [store.id])

  // The total comes from the server so tax and shipping are never calculated in the browser.
  useEffect(() => {
    if (zones === null || !cart || cart.items.length === 0) return
    let cancelled = false
    setQuote(null)
    checkoutApi
      .quote(store.id, zoneId, code)
      .then((q) => !cancelled && (setQuote(q), setError(null)))
      .catch((e) => {
        if (cancelled) return
        // A code that stopped working (switched off, used up, cart changed) is dropped with a reason.
        if (code) {
          setCode(undefined)
          setCodeError(errorMessage(e))
        } else setError(errorMessage(e))
      })
    return () => {
      cancelled = true
    }
  }, [store.id, zones, zoneId, cart, code])

  async function applyCode() {
    const typed = codeInput.trim()
    if (!typed) return
    setApplying(true)
    setCodeError(null)
    try {
      // Checked first on its own, so a wrong code shows a message here without disturbing the total.
      await checkoutApi.quote(store.id, zoneId, typed)
      setCode(typed)
      setCodeInput('')
    } catch (e) {
      setCodeError(errorMessage(e))
    } finally {
      setApplying(false)
    }
  }

  // Part E: a local method places the order here rather than sending the shopper to Stripe.
  const [method, setMethod] = useState<PayMethod>('card')
  // Off until the payment section reports that cards are offered here.
  const [cardOffered, setCardOffered] = useState(false)
  const onAvailability = useCallback((a: { card: boolean }) => setCardOffered(a.card), [])
  const showCard = method === 'card' && cardOffered
  const [delivery, setDelivery] = useState<DeliveryDetails>(emptyDelivery)

  async function handlePay() {
    setPaying(true)
    setError(null)
    try {
      const { checkoutUrl } = await checkoutApi.createSession(store.id, zoneId, code)
      window.location.assign(checkoutUrl)
    } catch (e) {
      setError(errorMessage(e))
      setPaying(false)
    }
  }

  if (cartLoading || zones === null) return <Spinner label="Loading checkout" />
  if (!cart || cart.items.length === 0) return <Navigate to={`/store/${store.id}/cart`} replace />

  return (
    <div className="flex flex-col gap-6">
      <ShopBackLink className="-mb-3" />
      <h1 className="title">Checkout</h1>
      {error && (
        <Alert>
          {error} <Link to={`/store/${store.id}/cart`} className="underline">Back to cart</Link>
        </Alert>
      )}

      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-12">
        <div className="flex w-full flex-1 flex-col gap-8">
          <section aria-labelledby="shipping-heading">
            <h2 id="shipping-heading" className="mb-3 text-lg font-bold tracking-tight">
              Shipping method
            </h2>
            {zones.length === 0 ? (
              <p className="rounded-control border border-border bg-surface px-4 py-3.5 text-sm text-text-secondary">
                This store has no shipping charge configured, so shipping is free.
              </p>
            ) : (
              <fieldset className="flex flex-col gap-2.5">
                <legend className="sr-only">Shipping method</legend>
                {zones.map((z) => (
                  <label
                    key={z.id}
                    className={`flex cursor-pointer items-center justify-between rounded-control bg-surface px-4 py-3.5 ${
                      zoneId === z.id ? 'border-2 border-brand-ink' : 'border border-border'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="shipping-zone"
                        value={z.id}
                        checked={zoneId === z.id}
                        onChange={() => setZoneId(z.id)}
                        className="h-4 w-4 accent-brand-ink"
                      />
                      <span>
                        <span className="block text-sm font-semibold">{z.name}</span>
                        {z.region !== z.name && <span className="block text-xs text-text-muted">{z.region}</span>}
                      </span>
                    </span>
                    <span className="text-sm font-bold">{formatMoney(z.rateAmount, store.currency)}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </section>

          <section aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="mb-3 text-lg font-bold tracking-tight">
              Payment
            </h2>
            {showCard && (
              <p className="rounded-control border border-border bg-surface px-4 py-3.5 text-sm leading-relaxed text-text-secondary">
                You will enter your email, shipping address and card details on Stripe&apos;s secure payment page. ZYRO never sees or
                stores your card number.
              </p>
            )}
            <div className={showCard ? 'mt-3' : ''}>
              <LocalPaymentSection
                storeId={store.id}
                method={method}
                onMethodChange={setMethod}
                delivery={delivery}
                onDeliveryChange={setDelivery}
                onAvailability={onAvailability}
                zoneId={zoneId}
                code={code}
                onPlaced={(order) =>
                  navigate(`/store/${store.id}/checkout/placed?order=${order.orderId}&method=${order.method}&track=${order.trackingToken}`, { state: { savings: order.savings, currency: order.currency } })
                }
              />
            </div>
          </section>
        </div>

        <aside className="flex w-full flex-col gap-4 brand-block rounded-3xl p-6 sm:p-8 lg:sticky lg:top-6 lg:w-96" aria-label="Order summary">
          <h2 className="text-base font-bold">Order summary</h2>
          <ul className="flex flex-col gap-3">
            {cart.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <div className="h-[52px] w-[52px] shrink-0 overflow-hidden rounded-lg bg-bg">
                  {item.imageUrl && <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />}
                </div>
                <span className="flex-1 text-sm">
                  {item.title} <span className="text-text-muted">× {item.quantity}</span>
                </span>
                <span className="text-sm font-semibold">{formatMoney(item.lineTotal, cart.currency)}</span>
              </li>
            ))}
          </ul>
          <div className="h-px bg-border" />

          <div className="flex flex-col gap-2">
            {code ? (
              <p className="flex items-center justify-between rounded-control bg-success-soft px-3 py-2 text-sm font-semibold text-success">
                <span>Code {quote?.discount?.code ?? code.toUpperCase()} applied</span>
                <button
                  onClick={() => {
                    setCode(undefined)
                    setCodeError(null)
                  }}
                  className="underline"
                  aria-label="Remove discount code"
                >
                  Remove
                </button>
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void applyCode()
                }}
                className="flex items-end gap-2"
                aria-label="Have a code?"
              >
                <div className="min-w-0 flex-1">
                  <Input id="discount-code" label="Discount code" maxLength={30} autoComplete="off" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} error={codeError ?? undefined} />
                </div>
                <Button type="submit" variant="secondary" disabled={applying || !codeInput.trim()} className="h-11 shrink-0">
                  {applying ? '...' : 'Apply'}
                </Button>
              </form>
            )}
            {code && codeError && <p role="alert" className="text-xs text-danger">{codeError}</p>}
          </div>

          {quote ? (
            <div className="flex flex-col gap-2.5" aria-live="polite">
              <TotalsRow label="Subtotal" value={formatMoney(quote.subtotal, quote.currency)} />
              {quote.discountAmount > 0 && <TotalsRow label={`Discount${quote.discount ? ` (${quote.discount.code})` : ''}`} value={`-${formatMoney(quote.discountAmount, quote.currency)}`} />}
              <TotalsRow label="Shipping" value={formatMoney(quote.shippingAmount, quote.currency)} />
              <TotalsRow label="Tax" value={formatMoney(quote.taxAmount, quote.currency)} />
              <div className="my-1 h-px bg-border" />
              <TotalsRow label="Total" value={formatMoney(quote.total, quote.currency)} strong />
            </div>
          ) : (
            !error && <Spinner label="Calculating total" />
          )}

          {showCard && (
            <Button onClick={() => void handlePay()} disabled={!quote || paying} className="mt-2 h-[50px]">
              {paying ? 'Redirecting to Stripe…' : quote ? `Pay ${formatMoney(quote.total, quote.currency)}` : 'Pay'}
            </Button>
          )}
        </aside>
      </div>
    </div>
  )
}
