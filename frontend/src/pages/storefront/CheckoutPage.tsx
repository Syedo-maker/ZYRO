import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { addressLine, addressesApi, fromSaved, type SavedAddress } from '../../lib/addressesApi'
import { ApiError } from '../../lib/apiClient'
import { deliveryBody, deliveryDays, deliveryProblems, type DeliveryDetails, type DeliveryField } from '../../lib/delivery'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { usePageMeta } from '../../lib/pageMeta'
import { paymentsApi, type PaymentOptions } from '../../lib/paymentsApi'
import { homeCountry } from '../../lib/places'
import { checkoutApi } from '../../lib/storefrontApi'
import { useDeliveryAreas } from '../../lib/useDeliveryAreas'
import type { Quote } from '../../types/commerce'
import { AddressFields } from './checkout/AddressFields'
import { Choice } from './checkout/Choice'
import { OrderSummary } from './checkout/OrderSummary'

type PayMethod = 'card' | 'cod' | 'bank_transfer'

/** What was typed is kept for this browser tab, so signing in or coming back from the payment page loses nothing. */
const draftKey = (storeId: string) => `zyro.checkout.${storeId}`
function readDraft(storeId: string, currency: string): DeliveryDetails {
  const empty = { name: '', phone: '', email: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: homeCountry(currency) }
  try {
    return { ...empty, ...JSON.parse(sessionStorage.getItem(draftKey(storeId)) ?? '{}') }
  } catch {
    return empty
  }
}
function keepDraft(storeId: string, details: DeliveryDetails | null) {
  try {
    if (details) sessionStorage.setItem(draftKey(storeId), JSON.stringify(details))
    else sessionStorage.removeItem(draftKey(storeId))
  } catch {
    // Storage is full or blocked: the form still works.
  }
}

const FIELD_ORDER: DeliveryField[] = ['name', 'phone', 'line1', 'city', 'email']

/**
 * Everything on one page: where it goes, how it gets there, how it is paid. The totals always come from
 * the server, and an order is refused if its total is no longer the one shown here.
 */
export function CheckoutPage() {
  const store = useStore()
  usePageMeta({ title: `Checkout | ${store.name}`, description: `Checkout at ${store.name}.`, robots: 'noindex' })
  const navigate = useNavigate()
  const { user, isAuthenticated, isLoading: authLoading } = useAuth()
  const { cart, isLoading: cartLoading, reload: reloadCart } = useCart()
  const areas = useDeliveryAreas(store.id)

  const [typed, setTyped] = useState(() => readDraft(store.id, store.currency))
  const [saved, setSaved] = useState<SavedAddress[]>([])
  /** The kept address in use; null for the form. */
  const [savedId, setSavedId] = useState<string | null>(null)
  const [save, setSave] = useState(true)
  /** Never ticked for them: it is their choice to make. */
  const [offers, setOffers] = useState(false)
  const [problems, setProblems] = useState<Partial<Record<DeliveryField, string>>>({})
  /** The city the delivery cost was asked for: the typed one once it is complete. */
  const [city, setCity] = useState(() => typed.city.trim())
  const [zoneId, setZoneId] = useState<string | undefined>()

  const [code, setCode] = useState<string | undefined>()
  const [codeError, setCodeError] = useState<string | null>(null)
  const [quote, setQuote] = useState<Quote | null>(null)
  const [updating, setUpdating] = useState(true)
  const [options, setOptions] = useState<PaymentOptions | null>(null)
  const [wanted, setWanted] = useState<PayMethod | null>(null)
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const kept = saved.find((a) => a.id === savedId)
  const details = kept ? fromSaved(kept, user?.email ?? '') : typed

  // Kept addresses: the last one used is chosen, unless the shopper has started typing another.
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    setTyped((t) => ({ ...t, name: t.name || (user?.name ?? ''), email: t.email || (user?.email ?? '') }))
    addressesApi
      .list()
      .then((list) => {
        if (cancelled) return
        setSaved(list)
        if (list[0] && !readDraft(store.id, store.currency).line1) {
          setSavedId(list[0].id)
          setCity(list[0].city)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user, store.id, store.currency])

  function change(field: DeliveryField, value: string) {
    const next = { ...typed, [field]: value }
    setTyped(next)
    keepDraft(store.id, next)
    if (problems[field]) setProblems({ ...problems, [field]: undefined })
  }
  function chooseCity(next: string) {
    setCity(next.trim())
    setZoneId(undefined)
  }

  // One rate for everywhere is known before any city is.
  const everywhere = areas?.length === 1 && areas[0].cities.length === 0 ? areas[0].id : undefined
  const shippingZoneId = zoneId ?? (city ? undefined : everywhere)
  const askQuote = useCallback((forCity: string, zone?: string, withCode?: string) => checkoutApi.quote(store.id, { city: forCity || undefined, shippingZoneId: zone, discountCode: withCode }), [store.id])

  const hasItems = Boolean(cart && cart.items.length > 0)
  useEffect(() => {
    if (!hasItems) return
    let cancelled = false
    setUpdating(true)
    askQuote(city, shippingZoneId, code)
      .then((q) => !cancelled && setQuote(q))
      .catch((e) => {
        if (cancelled) return
        // A code that stopped working (switched off, used up, cart changed) is dropped with a reason.
        if (code) {
          setCode(undefined)
          setCodeError(errorMessage(e))
        } else setError(errorMessage(e))
      })
      .finally(() => !cancelled && setUpdating(false))
    return () => {
      cancelled = true
    }
  }, [hasItems, cart, askQuote, city, shippingZoneId, code])

  // Which ways to pay: asked again a moment after the details change, as some depend on them.
  const complete = Object.keys(deliveryProblems(details)).length === 0
  const probe = JSON.stringify({
    method: 'cod',
    ...(complete ? deliveryBody(details) : { name: 'x', phone: '0000000000', address: { line1: 'x', city: city || 'x', country: details.country } }),
    shippingZoneId: quote?.delivery.chosenId ?? undefined,
    discountCode: code,
  })
  useEffect(() => {
    if (!hasItems || !quote) return
    let cancelled = false
    const timer = setTimeout(() => {
      paymentsApi
        .options(store.id, JSON.parse(probe))
        .then((o) => !cancelled && setOptions(o))
        // A failed refresh keeps the choices already on the page.
        .catch((e) => !cancelled && setOptions((o) => (o || setError(errorMessage(e, 'Could not load the ways to pay. Reload the page to try again.')), o)))
    }, options ? 400 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // `options` only sets the first wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasItems, quote === null, store.id, probe])

  const payable: PayMethod[] = options
    ? [...(options.card?.available ? ['card' as const] : []), ...(options.cod.available ? ['cod' as const] : []), ...(options.bankTransfer.available ? ['bank_transfer' as const] : [])]
    : []
  const method = wanted && payable.includes(wanted) ? wanted : payable[0]

  async function applyCode(next: string) {
    setCodeError(null)
    try {
      // Checked on its own first, so a wrong code leaves the total alone, and a right one shows with its total.
      setQuote(await askQuote(city, shippingZoneId, next))
      setCode(next)
      return true
    } catch (e) {
      setCodeError(errorMessage(e))
      return false
    }
  }

  function showProblems(found: Partial<Record<DeliveryField, string>>) {
    if (kept) {
      // An address kept long ago can miss something asked for today: finish it in the form.
      setTyped(details)
      setSavedId(null)
    }
    setProblems(found)
    const first = FIELD_ORDER.find((f) => found[f])
    if (first) requestAnimationFrame(() => document.getElementById(`d-${first}`)?.focus())
  }

  async function place(e: React.FormEvent) {
    e.preventDefault()
    if (!method || !quote || placing) return
    setError(null)
    const found = deliveryProblems(details)
    if (Object.keys(found).length > 0) return showProblems(found)
    setPlacing(true)
    try {
      // The button can be pressed straight from the city field, before its delivery cost is known.
      const now = await askQuote(details.city, zoneId, code)
      setCity(details.city.trim())
      setQuote(now)
      if (!now.delivery.delivers) {
        setPlacing(false)
        return showProblems({ city: `${store.name} does not deliver to ${details.city.trim()}` })
      }
      if (now.total !== quote.total) {
        setPlacing(false)
        return setError(`The total is now ${formatMoney(now.total, now.currency)}.`)
      }
      const extras = {
        shippingZoneId: now.delivery.chosenId ?? undefined,
        discountCode: code,
        expectedTotal: now.total,
        saveAddress: isAuthenticated && (Boolean(kept) || save),
        offers: (offers && details.email.trim() !== '') || undefined,
      }
      if (method === 'card') {
        const { checkoutUrl } = await checkoutApi.createSession(store.id, { delivery: deliveryBody(details), ...extras })
        window.location.assign(checkoutUrl)
        return
      }
      const order = await paymentsApi.placeOrder(store.id, { method, ...deliveryBody(details), ...extras })
      keepDraft(store.id, null)
      navigate(`/store/${store.slug}/checkout/placed?order=${order.orderId}&method=${order.method}&track=${order.trackingToken}`, { state: { savings: order.savings, currency: order.currency } })
    } catch (err) {
      setError(errorMessage(err, 'Could not place your order.'))
      setPlacing(false)
      // The prices or the stock changed meanwhile: show what they are now.
      if (err instanceof ApiError && err.status === 409) await reloadCart().catch(() => undefined)
    }
  }

  if (cartLoading || authLoading) return <Spinner label="Loading checkout" />
  if (!cart || cart.items.length === 0) return <Navigate to={`/store/${store.slug}/cart`} replace />

  const heading = 'text-xl font-bold tracking-tight'
  const refused = city && quote && !quote.delivery.delivers ? `${store.name} does not deliver to ${city}` : undefined
  const money = (n: number) => formatMoney(n, store.currency)
  const choices = city && quote ? quote.delivery.options : []
  const closed = options && payable.length === 0

  return (
    <div className="flex flex-col gap-8">
      <h1 className="title">Checkout</h1>

      <div className="flex flex-col items-start gap-10 lg:flex-row lg:gap-12">
        <form id="checkout" noValidate onSubmit={(e) => void place(e)} className="flex w-full min-w-0 flex-1 flex-col gap-10">
          <section aria-labelledby="delivery-heading" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="delivery-heading" className={heading}>Delivery address</h2>
              {!isAuthenticated && (
                <p className="text-sm text-text-secondary">
                  Have an account? <Link to={`/store/${store.slug}/account/login?next=${encodeURIComponent(`/store/${store.slug}/checkout`)}`} className="font-semibold text-text underline underline-offset-4">Log in</Link>
                </p>
              )}
            </div>
            {saved.length > 0 && (
              <fieldset className="flex flex-col gap-2.5">
                <legend className="sr-only">Your addresses</legend>
                {saved.map((a) => (
                  <Choice key={a.id} name="address" value={a.id} checked={savedId === a.id} title={a.name} note={addressLine(a)} onChange={() => { setSavedId(a.id); chooseCity(a.city) }} />
                ))}
                <Choice name="address" value="new" checked={savedId === null} title="Another address" onChange={() => { setSavedId(null); chooseCity(typed.city) }} />
              </fieldset>
            )}
            {!kept && (
              <>
                <AddressFields value={typed} problems={{ ...problems, city: problems.city ?? (typed.city.trim() === city ? refused : undefined) }} onChange={change} onCityDone={(c) => c.trim() !== city && chooseCity(c)} />
                {isAuthenticated && (
                  <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
                    Save this address
                  </label>
                )}
              </>
            )}
            {details.email.trim() && (
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="h-4 w-4 accent-brand-ink" />
                Email me offers from {store.name}
              </label>
            )}
            {kept && refused && <Alert>{refused}.</Alert>}
          </section>

          {choices.length > 1 && (
            <section aria-labelledby="options-heading" className="flex flex-col gap-4">
              <h2 id="options-heading" className={heading}>Delivery</h2>
              <fieldset className="flex flex-col gap-2.5">
                <legend className="sr-only">Delivery option</legend>
                {choices.map((o) => (
                  <Choice
                    key={o.id}
                    name="shipping-zone"
                    value={o.id}
                    checked={quote?.delivery.chosenId === o.id}
                    onChange={() => setZoneId(o.id)}
                    title={o.name}
                    note={[deliveryDays(o), o.amount > 0 && o.freeAbove ? `Free from ${money(o.freeAbove)}` : null].filter(Boolean).join('. ')}
                    end={o.amount === 0 ? 'Free' : money(o.amount)}
                  />
                ))}
              </fieldset>
            </section>
          )}

          <section aria-labelledby="payment-heading" className="flex flex-col gap-4">
            <h2 id="payment-heading" className={heading}>Payment</h2>
            {closed ? (
              <Alert tone="info">{options.cod.note ?? `${store.name} is not taking orders online at the moment.`}</Alert>
            ) : options ? (
              <fieldset className="flex flex-col gap-2.5">
                <legend className="sr-only">Payment method</legend>
                {options.card?.available && <Choice name="pay-method" value="card" checked={method === 'card'} onChange={() => setWanted('card')} title="Card" note="You enter your card on the next page." />}
                {(options.cod.available || options.cod.note) && (
                  <Choice
                    name="pay-method"
                    value="cod"
                    checked={method === 'cod'}
                    disabled={!options.cod.available}
                    onChange={() => setWanted('cod')}
                    title="Cash on delivery"
                    note={!options.cod.available ? options.cod.note : options.cod.advanceAmount ? `Pay ${money(options.cod.advanceAmount)} now and the rest to the courier.` : undefined}
                  />
                )}
                {options.bankTransfer.available && (
                  <Choice name="pay-method" value="bank_transfer" checked={method === 'bank_transfer'} onChange={() => setWanted('bank_transfer')} title="Bank or wallet transfer" note={`You get the ${options.bankTransfer.bankName ?? 'account'} details after placing the order.`} />
                )}
              </fieldset>
            ) : (
              !error && <Spinner label="Loading the ways to pay" />
            )}
          </section>
        </form>

        <OrderSummary cart={cart} quote={quote} updating={updating} code={code} codeError={codeError} onApplyCode={applyCode} onRemoveCode={() => { setCode(undefined); setCodeError(null) }}>
          {error && <Alert>{error} <Link to={`/store/${store.slug}/cart`} className="underline underline-offset-4">Change cart</Link></Alert>}
          <Button type="submit" form="checkout" size="lg" loading={placing} disabled={!quote || !method}>
            {method === 'card' && quote ? `Pay ${money(quote.total)}` : 'Place order'}
          </Button>
        </OrderSummary>
      </div>
    </div>
  )
}
