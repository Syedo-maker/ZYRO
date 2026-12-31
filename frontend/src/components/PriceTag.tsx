import { formatMoney } from '../lib/format'
import { percentLabel } from '../lib/prices'
import type { Product } from '../types/api'

const SIZES = {
  sm: { sale: 'text-sm font-bold', actual: 'text-xs', badge: 'px-2 py-0.5 text-xs' },
  lg: { sale: 'font-serif text-5xl leading-none tracking-tight', actual: 'text-base', badge: 'px-2.5 py-1 text-xs' },
} as const

/**
 * A product's price as shoppers see it: what they pay, prominent; when it is discounted, the MRP
 * struck through after it and a badge in the owner's own terms, "Rs 200 off" or "15% off". Screen
 * readers hear "was" and "now" rather than a strike they cannot see. Used on the product card, the
 * product page and the admin product list.
 */
export function PriceTag({
  product,
  currency,
  size = 'sm',
  badge = true,
}: {
  product: Partial<Pick<Product, 'priceVaries'>> & Pick<Product, 'salePrice' | 'actualPrice' | 'discountType' | 'discountValue' | 'discountAmount'>
  currency: string
  size?: keyof typeof SIZES
  /** The "15% off" badge, for shoppers. The admin list goes without it. */
  badge?: boolean
}) {
  const s = SIZES[size]
  const discounted = product.discountType !== null && product.discountValue !== null && product.discountAmount > 0
  // Options at different prices: the lowest, said to be that. A chosen option shows its own price.
  const from = product.priceVaries ? <span className="font-sans text-sm font-medium tracking-normal text-text-secondary">From </span> : null
  if (!discounted) return <p className={s.sale}>{from}{formatMoney(product.salePrice, currency)}</p>
  const saving = product.discountType === 'percent' ? `${percentLabel(product.discountValue!)}% off` : `${formatMoney(product.discountAmount, currency)} off`
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className={s.sale}>
        {from ?? <span className="sr-only">Now </span>}
        {formatMoney(product.salePrice, currency)}
      </span>
      <s className={`${s.actual} text-text-muted`}>
        <span className="sr-only">was </span>
        {formatMoney(product.actualPrice, currency)}
      </s>
      {badge && <span className={`self-center rounded-md bg-accent font-semibold text-on-accent ${s.badge}`}>{saving}</span>}
    </p>
  )
}
