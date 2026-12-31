import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, isUnreachable } from '../lib/apiClient'
import { offlineQuote, offlineRef, searchKept, takeFromKept } from '../lib/offlinePricing'
import { errorMessage } from '../lib/ordersApi'
import { posApi } from '../lib/posApi'
import { readDevice, registerStore, saveDevice, type DeviceSettings, type WaitingSale } from '../lib/registerStore'
import type { CartLine, HeldSale, ManualDiscount, OfflineCatalog, OfflineSaleInput, PosCustomer, PosProduct, PosQuote, PosSession, PosShift, Sale, SaleLineInput } from '../types/pos'

interface PosContextValue {
  storeId: string
  session: PosSession
  shift: PosShift | null
  setShift: (shift: PosShift | null) => void

  /** This device: where it works and how it prints. */
  device: DeviceSettings
  locationId: string
  setDevice: (settings: DeviceSettings) => Promise<void>

  /** False while ZYRO cannot be reached. Cash sales go on, and wait on this device. */
  online: boolean
  /** Sales made offline that ZYRO does not have yet. */
  waiting: WaitingSale[]
  /** The session ended while offline: someone has to log in before the sales can be sent. */
  loginNeeded: boolean
  goOffline: () => void
  sync: () => Promise<void>
  findProducts: (query: { q?: string; code?: string }) => Promise<PosProduct[]>
  /** Finishes a cash sale without ZYRO. The same id sent before is the same sale. */
  sellOffline: (args: { quote: PosQuote; tendered: number; clientRequestId: string }) => Promise<Sale>

  cart: CartLine[]
  discount: ManualDiscount | null
  customer: PosCustomer | null
  quote: PosQuote | null
  quoteError: string | null
  quoting: boolean

  /** `variantId` for a product with options. */
  addProduct: (product: PosProduct, variantId?: string) => void
  setQuantity: (variantId: string, quantity: number) => void
  removeLine: (variantId: string) => void
  setDiscount: (discount: ManualDiscount | null) => void
  setCustomer: (customer: PosCustomer | null) => void
  clearCart: () => void
  loadHeld: (held: HeldSale) => void
}

const PosContext = createContext<PosContextValue | null>(null)

interface PersistedCart {
  cart: CartLine[]
  discount: ManualDiscount | null
  customer: PosCustomer | null
}

// The cart survives a page reload (a cashier bumping F5 must not lose a customer's basket),
// but not closing the tab. Storage can be unavailable, so every access is guarded.
export const saleItems = (cart: CartLine[]): SaleLineInput[] => cart.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity }))
const cartKey = (storeId: string) => `zyro-pos-cart:${storeId}`
function readCart(storeId: string): PersistedCart {
  try {
    const raw = sessionStorage.getItem(cartKey(storeId))
    if (raw) {
      const saved = JSON.parse(raw) as PersistedCart
      // A line kept by a page from before products had options names only its product.
      return { ...saved, cart: saved.cart.map((l) => ({ ...l, variantId: l.variantId ?? l.productId })) }
    }
  } catch {
    /* fall through to an empty cart */
  }
  return { cart: [], discount: null, customer: null }
}

/** A sale made offline, as its receipt shows it. ZYRO gives it a number when it gets there. */
function offlineSale(body: OfflineSaleInput, quote: PosQuote, session: PosSession, customer: PosCustomer | null): Sale {
  const change = Math.round((body.tendered - body.total) * 100) / 100
  return {
    id: body.clientRequestId,
    storeId: session.store.id,
    orderNumber: 0,
    offlineRef: offlineRef(body.clientRequestId),
    channel: 'pos',
    status: 'completed',
    paymentStatus: 'paid',
    paidAmount: body.total,
    refundedAmount: 0,
    fulfilment: 'not_needed',
    trackingToken: '',
    customer,
    guestEmail: null,
    shippingName: null,
    shippingAddress: null,
    subtotal: quote.subtotal,
    discountAmount: body.discountAmount,
    discountReason: body.discountReason,
    taxAmount: quote.taxAmount,
    taxIncluded: body.taxIncluded,
    shippingMethod: null,
    deliveryMinDays: null,
    deliveryMaxDays: null,
    shippingAmount: 0,
    total: body.total,
    currency: session.store.currency,
    savings: 0,
    createdAt: body.soldAt,
    items: body.items.map((i) => ({ ...i, id: i.variantId, productTitleSnapshot: i.title, unitMrp: i.unitPrice, unitDiscount: 0, returnedQuantity: 0, lineTotal: Math.round(i.unitPrice * i.quantity * 100) / 100 })),
    payments: [{ id: 'cash', method: 'cash', amount: body.total, status: 'succeeded', tenderedAmount: body.tendered, changeGiven: change }],
    returns: [],
    shiftId: body.shiftId,
    store: { name: session.store.name, currency: session.store.currency },
    cashier: { id: session.user.id, name: session.user.name || session.user.email },
    changeDue: change,
  } as unknown as Sale
}

export function PosProvider({
  storeId,
  session,
  initialShift,
  initialCatalog = null,
  startOffline = false,
  onReconnect,
  children,
}: {
  storeId: string
  session: PosSession
  initialShift: PosShift | null
  initialCatalog?: OfflineCatalog | null
  startOffline?: boolean
  onReconnect?: () => void
  children: ReactNode
}) {
  const [shift, setShift] = useState<PosShift | null>(initialShift)
  const [device, setDeviceState] = useState(() => readDevice(storeId))
  const locationId = (session.locations.find((l) => l.id === device.locationId) ?? session.locations[0]).id
  const [online, setOnline] = useState(!startOffline)
  const [catalog, setCatalog] = useState<OfflineCatalog | null>(initialCatalog)
  const [waiting, setWaiting] = useState<WaitingSale[]>([])
  const [loginNeeded, setLoginNeeded] = useState(false)
  const [{ cart, discount, customer }, setState] = useState<PersistedCart>(() => readCart(storeId))
  const [quote, setQuote] = useState<PosQuote | null>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)
  const [quoting, setQuoting] = useState(false)

  useEffect(() => {
    try {
      sessionStorage.setItem(cartKey(storeId), JSON.stringify({ cart, discount, customer }))
    } catch {
      /* not persisted; the register still works */
    }
  }, [storeId, cart, discount, customer])

  const goOffline = useCallback(() => setOnline(false), [])

  // ---- What is kept on this device -----------------------------------------------------------------
  useEffect(() => {
    void registerStore.keep({ storeId, session, shift, catalog })
  }, [storeId, session, shift, catalog])

  const refreshCatalog = useCallback(async () => {
    try {
      setCatalog(await posApi.offline(storeId, locationId))
    } catch (err) {
      if (isUnreachable(err)) goOffline()
    }
  }, [storeId, locationId, goOffline])
  useEffect(() => {
    if (!online) return
    void refreshCatalog()
    const timer = setInterval(() => void refreshCatalog(), 15 * 60_000)
    return () => clearInterval(timer)
  }, [online, refreshCatalog])

  // ---- Sending what was sold offline ---------------------------------------------------------------
  const syncing = useRef(false)
  const sync = useCallback(async () => {
    if (syncing.current) return
    syncing.current = true
    let sent = 0
    try {
      for (const sale of await registerStore.waiting(storeId)) {
        try {
          await posApi.sendOfflineSale(storeId, sale.body)
          await registerStore.sent(sale.clientRequestId)
          sent++
        } catch (err) {
          if (isUnreachable(err)) {
            goOffline()
            break
          }
          if (err instanceof ApiError && err.status === 401) {
            setLoginNeeded(true)
            break
          }
          await registerStore.mark(sale, errorMessage(err))
        }
        setWaiting(await registerStore.waiting(storeId))
      }
    } finally {
      syncing.current = false
      setWaiting(await registerStore.waiting(storeId))
    }
    if (sent > 0) void refreshCatalog()
  }, [storeId, goOffline, refreshCatalog])

  // Straight away when the register opens or the internet is back, then every minute for what was refused.
  useEffect(() => {
    if (!online) {
      void registerStore.waiting(storeId).then(setWaiting)
      return
    }
    void sync()
    const timer = setInterval(() => void sync(), 60_000)
    return () => clearInterval(timer)
  }, [online, storeId, sync])

  // While offline, ask every few seconds whether ZYRO answers again.
  const reconnected = useRef(onReconnect)
  useEffect(() => {
    reconnected.current = onReconnect
  }, [onReconnect])
  useEffect(() => {
    window.addEventListener('offline', goOffline)
    return () => window.removeEventListener('offline', goOffline)
  }, [goOffline])
  useEffect(() => {
    if (online) return
    let asking = false
    const ask = async () => {
      if (asking || !navigator.onLine) return
      asking = true
      try {
        setShift(await posApi.currentShift(storeId, locationId))
        setLoginNeeded(false)
        setOnline(true)
        reconnected.current?.()
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) setLoginNeeded(true)
      } finally {
        asking = false
      }
    }
    const timer = setInterval(() => void ask(), 8000)
    window.addEventListener('online', ask)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', ask)
    }
  }, [online, storeId, locationId])

  const findProducts = useCallback(
    async (query: { q?: string; code?: string }) => {
      if (online) {
        try {
          return await posApi.searchProducts(storeId, { ...query, locationId })
        } catch (err) {
          if (!isUnreachable(err)) throw err
          goOffline()
        }
      }
      return searchKept(catalog?.products ?? [], query)
    },
    [online, storeId, locationId, catalog, goOffline]
  )

  // Price the cart on the server after every change, so the totals shown are the totals
  // that will be charged. A counter drops answers that arrive out of order.
  const seq = useRef(0)
  useEffect(() => {
    if (cart.length === 0) {
      seq.current++
      setQuote(null)
      setQuoteError(null)
      setQuoting(false)
      return
    }
    const mine = ++seq.current
    if (!online) {
      const kept = catalog && offlineQuote({ ...catalog, currency: session.store.currency }, cart, discount)
      const tooMuch = kept && discount && !session.permissions.unlimitedDiscounts && kept.discountPercent > session.settings.maxCashierDiscountPercent
      setQuote(tooMuch ? null : kept)
      setQuoteError(!kept ? 'This register has not saved the shop\u2019s prices yet, so it cannot sell without the internet.' : tooMuch ? `Cashiers can give up to ${session.settings.maxCashierDiscountPercent}% off.` : null)
      setQuoting(false)
      return
    }
    setQuoting(true)
    const timer = setTimeout(() => {
      posApi
        .quote(storeId, saleItems(cart), discount, locationId)
        .then((q) => {
          if (mine !== seq.current) return
          setQuote(q)
          setQuoteError(null)
        })
        .catch((err: unknown) => {
          if (mine !== seq.current) return
          if (isUnreachable(err)) return goOffline()
          setQuote(null)
          setQuoteError(err instanceof ApiError ? (err.detail ?? err.message) : 'Could not price this sale. Check your connection.')
        })
        .finally(() => {
          if (mine === seq.current) setQuoting(false)
        })
    }, 200)
    return () => clearTimeout(timer)
  }, [storeId, cart, discount, locationId, online, catalog, session, goOffline])

  const setDevice = useCallback(
    async (next: DeviceSettings) => {
      if (next.locationId && next.locationId !== locationId) setShift(await posApi.currentShift(storeId, next.locationId))
      saveDevice(storeId, next)
      setDeviceState(next)
    },
    [storeId, locationId]
  )

  const sellOffline = useCallback(
    async ({ quote: q, tendered, clientRequestId }: { quote: PosQuote; tendered: number; clientRequestId: string }): Promise<Sale> => {
      if (!shift) throw new Error('Open a shift before selling.')
      const soldAt = new Date().toISOString()
      const body: OfflineSaleInput = {
        clientRequestId,
        shiftId: shift.id,
        soldAt,
        cashierUserId: session.user.id,
        customerId: customer?.id ?? null,
        items: q.lines.map(({ productId, variantId, title, unitPrice, quantity, taxable }) => ({ productId, variantId, title, unitPrice, quantity, taxable })),
        discountAmount: q.discountAmount,
        discountReason: discount?.reason ?? q.discountCode,
        discountId: q.discountId,
        taxRate: q.taxRate,
        taxIncluded: q.taxIncluded,
        total: q.total,
        tendered,
      }
      try {
        await registerStore.add(storeId, body)
      } catch {
        throw new Error('This browser could not keep the sale, so it was not made. Free some space, or wait for the internet.')
      }
      setWaiting(await registerStore.waiting(storeId))
      setCatalog((c) => c && { ...c, products: takeFromKept(c.products, body.items) })
      return offlineSale(body, q, session, customer)
    },
    [storeId, shift, session, customer, discount]
  )

  const value = useMemo<PosContextValue>(
    () => ({
      storeId,
      session,
      shift,
      setShift,
      device,
      locationId,
      setDevice,
      online,
      waiting,
      loginNeeded,
      goOffline,
      sync,
      findProducts,
      sellOffline,
      cart,
      discount,
      customer,
      quote,
      quoteError,
      quoting,
      addProduct: (p, variantId) =>
        setState((s) => {
          const v = p.variants.find((x) => x.id === variantId)
          const line = v
            ? { productId: p.id, variantId: v.id, title: `${p.title} (${v.title})`, unitPrice: v.price, stock: v.stock, image: v.image }
            : { productId: p.id, variantId: p.id, title: p.title, unitPrice: p.price, stock: p.stock, image: p.image }
          const existing = s.cart.some((l) => l.variantId === line.variantId)
          const cartNext = existing
            ? s.cart.map((l) => (l.variantId === line.variantId ? { ...l, quantity: l.quantity + 1, stock: line.stock } : l))
            : [...s.cart, { ...line, quantity: 1 }]
          return { ...s, cart: cartNext }
        }),
      setQuantity: (variantId, quantity) =>
        setState((s) => ({
          ...s,
          cart: quantity < 1 ? s.cart.filter((l) => l.variantId !== variantId) : s.cart.map((l) => (l.variantId === variantId ? { ...l, quantity } : l)),
        })),
      removeLine: (variantId) => setState((s) => ({ ...s, cart: s.cart.filter((l) => l.variantId !== variantId) })),
      setDiscount: (d) => setState((s) => ({ ...s, discount: d })),
      setCustomer: (c) => setState((s) => ({ ...s, customer: c })),
      clearCart: () => setState({ cart: [], discount: null, customer: null }),
      loadHeld: (held) =>
        setState({
          cart: held.items.map((i) => ({ productId: i.productId, variantId: i.variantId, title: i.title, quantity: i.quantity, unitPrice: null, stock: null, image: null })),
          discount: held.discount,
          customer: held.customerId ? { id: held.customerId, name: held.customerName, email: null, phone: null } : null,
        }),
    }),
    [storeId, session, shift, device, locationId, setDevice, online, waiting, loginNeeded, goOffline, sync, findProducts, sellOffline, cart, discount, customer, quote, quoteError, quoting]
  )

  return <PosContext.Provider value={value}>{children}</PosContext.Provider>
}

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext)
  if (!ctx) throw new Error('usePos must be used within a PosLayout')
  return ctx
}
