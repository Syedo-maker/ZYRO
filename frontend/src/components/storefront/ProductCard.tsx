import { Link } from 'react-router-dom'
import { Button, buttonStyles } from '../ui/Button'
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
  storeId,
  currency,
  adding,
  onAdd,
}: {
  product: Product
  storeId: string
  currency: string
  adding: boolean
  onAdd: (product: Product) => void
}) {
  const soldOut = product.stock < 1
  return (
    <li className="flex flex-col">
      <Link to={`/store/${storeId}/products/${product.id}`} className="group flex flex-1 flex-col gap-2 rounded-2xl">
        <div className="relative mb-1 aspect-square overflow-hidden rounded-2xl bg-surface">
          {product.images[0] ? (
            <img src={product.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span aria-hidden="true" className="flex h-full items-center justify-center font-display text-3xl font-bold text-border">
              {product.title.slice(0, 1).toUpperCase()}
            </span>
          )}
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
          <Link to={`/store/${storeId}/products/${product.id}`} aria-label={`Choose options for ${product.title}`} className={buttonStyles({ variant: 'secondary', className: 'h-11 w-full' })}>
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
