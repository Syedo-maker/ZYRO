import { useStore } from '../../context/StoreContext'
import { Link, useLocation } from 'react-router-dom'
import { Button, buttonStyles } from '../ui/Button'
import { ProductPhoto } from './ProductPhoto'
import { StarRating } from '../StarRating'
import { PriceTag } from '../PriceTag'
import type { Product } from '../../types/api'

/**
 * A product in a grid: the picture, name, rating and price open the product page; "Add to cart"
 * is its own button next to the link (never nested inside it) so both work from the keyboard. A product
 * with sizes or colours says "Choose options" instead.
 */
export function ProductCard({
  product,
  currency,
  adding,
  onAdd,
}: {
  product: Product
  currency: string
  adding: boolean
  onAdd: (product: Product) => void
}) {
  const { slug } = useStore()
  // Opened from a list, the product's way back returns to that list as it was (lib/routeMap.ts).
  const { pathname, search } = useLocation()
  const list = pathname.slice(`/store/${slug}`.length) + search
  const from = /^\/(products\?.|collections\/)/.test(list) ? { list } : undefined
  const soldOut = product.stock < 1
  return (
    <li className="flex flex-col">
      <Link to={`/store/${slug}/products/${product.id}`} state={from} className="group flex flex-1 flex-col gap-2 rounded-2xl">
        <div className="relative mb-1 @container aspect-square overflow-hidden rounded-2xl bg-surface">
          <ProductPhoto small src={product.images[0]} title={product.title} />
          {soldOut && (
            <span className="absolute left-2 top-2 rounded-full bg-text px-3 py-1 text-xs font-semibold text-bg">Sold out</span>
          )}
        </div>
        <h3 className="text-base font-semibold leading-snug group-hover:text-brand-ink">{product.title}</h3>
        {!!product.reviewCount && <StarRating value={product.averageRating} count={product.reviewCount} size="sm" />}
        <PriceTag product={product} currency={currency} />
      </Link>
      <div className="pt-3">
        {product.variants.length > 0 && !soldOut ? (
          // Which one is a choice made on its page, where its price and picture show.
          <Link to={`/store/${slug}/products/${product.id}`} state={from} aria-label={`Choose options for ${product.title}`} className={buttonStyles({ variant: 'secondary', className: 'h-11 w-full' })}>
            Choose options
          </Link>
        ) : (
          <Button variant="secondary" className="h-11 w-full" disabled={soldOut || adding} onClick={() => onAdd(product)}>
            {soldOut ? 'Sold out' : adding ? 'Adding...' : 'Add to cart'}
          </Button>
        )}
      </div>
    </li>
  )
}
