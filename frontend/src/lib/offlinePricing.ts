// How the register prices a cart, finds a product and writes a sale while it has no internet. The sums are
// those of the server (backend commerce/pricing.service.ts and discounts/discount.rules.ts); the backend test
// pos-register.test.ts prices the same carts both ways and compares every figure.
import type { CartLine, ManualDiscount, OfflineCatalog, OfflineDiscount, PosProduct, PosQuote } from '../types/pos'

const cents = (n: number) => Math.round(n * 100)

interface Line {
  productId: string
  unitPrice: number
  quantity: number
}

/** What a discount takes off, in cents; 0 when the cart does not qualify. */
function discountCents(d: Pick<OfflineDiscount, 'type' | 'value'> & Partial<OfflineDiscount>, lines: Line[], subtotal: number, now: number): number {
  if (d.startsAt && Date.parse(d.startsAt) > now) return 0
  if (d.expiresAt && Date.parse(d.expiresAt) <= now) return 0
  if (d.minSubtotal != null && subtotal < cents(d.minSubtotal)) return 0
  if (d.type === 'percentage') return Math.min(Math.round((subtotal * Math.round(d.value * 100)) / 10000), subtotal)
  if (d.type === 'fixed') return Math.min(cents(d.value), subtotal)
  const buy = d.buyQuantity ?? 0
  const get = d.getQuantity ?? 0
  if (buy < 1 || get < 1) return 0
  // Of every (buy + get) units that count, `get` are free, the cheapest first.
  const counted = lines.filter((l) => !d.productIds?.length || d.productIds.includes(l.productId)).sort((a, b) => a.unitPrice - b.unitPrice)
  let free = Math.floor(counted.reduce((n, l) => n + l.quantity, 0) / (buy + get)) * get
  let off = 0
  for (const l of counted) {
    const n = Math.min(free, l.quantity)
    off += n * cents(l.unitPrice)
    free -= n
  }
  return off
}

/** The price of a cart, in the shape the server answers with. An item no longer in the kept catalogue keeps the price it was added at. */
export function offlineQuote(catalog: OfflineCatalog & { currency: string }, cart: Pick<CartLine, 'productId' | 'variantId' | 'quantity' | 'title' | 'unitPrice'>[], discount: ManualDiscount | null, now = Date.now()): PosQuote {
  const byId = new Map(catalog.products.map((p) => [p.id, p]))
  const lines = cart.map((l) => {
    const product = byId.get(l.productId)
    const variant = product?.variants.find((v) => v.id === l.variantId)
    const unitPrice = variant?.price ?? product?.price ?? l.unitPrice ?? 0
    const title = product ? (variant ? `${product.title} (${variant.title})` : product.title) : l.title
    return { productId: l.productId, variantId: l.variantId, title, unitPrice, quantity: l.quantity, taxable: product?.taxable ?? true, lineTotal: (cents(unitPrice) * l.quantity) / 100 }
  })
  const subtotal = lines.reduce((n, l) => n + cents(l.lineTotal), 0)

  let off = discount ? discountCents(discount, lines, subtotal, now) : 0
  let offer: OfflineDiscount | null = null
  if (!discount) {
    for (const d of catalog.discounts) {
      const amount = discountCents(d, lines, subtotal, now)
      if (amount > off && amount < subtotal) {
        off = amount
        offer = d
      }
    }
  }

  const taxable = lines.reduce((n, l) => (l.taxable ? n + cents(l.lineTotal) : n), 0)
  const base = taxable - (subtotal > 0 ? Math.round((off * taxable) / subtotal) : 0)
  const rate = Math.round(catalog.taxRate * 100)
  const tax = Math.round((base * rate) / (catalog.taxIncluded ? 10000 + rate : 10000))
  return {
    currency: catalog.currency,
    taxRate: catalog.taxRate,
    lines,
    subtotal: subtotal / 100,
    discountAmount: off / 100,
    discountCode: offer?.name ?? null,
    discountId: offer?.id ?? null,
    discountPercent: subtotal > 0 ? Number(((off / subtotal) * 100).toFixed(2)) : 0,
    taxAmount: tax / 100,
    taxIncluded: catalog.taxIncluded,
    total: (subtotal - off + (catalog.taxIncluded ? 0 : tax)) / 100,
    shortages: [],
  }
}

/** The kept products that match what was typed, or the one a scanned code belongs to. */
export function searchKept(products: PosProduct[], query: { q?: string; code?: string }, limit = 30): PosProduct[] {
  if (query.code) {
    const code = query.code
    return products.flatMap((p) => {
      const variant = p.variants.find((v) => v.sku === code)
      return variant || p.sku === code ? [{ ...p, variantId: variant?.id ?? null }] : []
    })
  }
  const q = query.q?.toLowerCase() ?? ''
  const hit = (s: string | null) => !!s && s.toLowerCase().includes(q)
  return products.filter((p) => !q || hit(p.title) || hit(p.sku) || p.variants.some((v) => hit(v.sku))).slice(0, limit)
}

/** The kept catalogue after a sale: what was sold is no longer on the shelf. */
export function takeFromKept(products: PosProduct[], sold: { productId: string; variantId: string; quantity: number }[]): PosProduct[] {
  return products.map((p) => {
    const mine = sold.filter((s) => s.productId === p.id)
    if (mine.length === 0) return p
    const of = (id: string) => mine.filter((s) => s.variantId === id).reduce((n, s) => n + s.quantity, 0)
    return { ...p, stock: p.stock - mine.reduce((n, s) => n + s.quantity, 0), variants: p.variants.map((v) => ({ ...v, stock: v.stock - of(v.id) })) }
  })
}

/** The code on a receipt printed offline: the end of the sale's own key, which the Sales page finds. */
export const offlineRef = (clientRequestId: string) => clientRequestId.slice(-6).toUpperCase()
