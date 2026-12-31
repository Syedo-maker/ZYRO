import { useCallback, useEffect, useState } from 'react'
import { ShopWayBack } from '../../components/nav/ShopWayBack'
import { useShopBack } from '../../components/nav/useShopBack'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { StarRating } from '../../components/StarRating'
import { ProductPhoto } from '../../components/storefront/ProductPhoto'
import { PriceTag } from '../../components/PriceTag'
import { RecommendationsSection } from '../../components/storefront/RecommendationsSection'
import { ReviewsSection } from '../../components/storefront/ReviewsSection'
import { deliverySummary } from '../../lib/delivery'
import { useDeliveryAreas } from '../../lib/useDeliveryAreas'
import { formatMoney } from '../../lib/format'
import { rememberViewed } from '../../lib/recentlyViewed'
import { ApiError } from '../../lib/apiClient'
import { errorMessage } from '../../lib/ordersApi'
import { catalogApi } from '../../lib/shopApi'
import { useAddToCart } from '../../lib/useAddToCart'
import { chosenVariant, valueState } from '../../lib/variants'
import { clampDescription, usePageMeta } from '../../lib/pageMeta'
import type { Product, ProductVariant } from '../../types/api'

function stockNote(stock: number): { text: string; tone: string } {
  if (stock < 1) return { text: 'Sold out', tone: 'text-danger' }
  if (stock <= 5) return { text: `Only ${stock} left in stock`, tone: 'text-warning' }
  return { text: 'In stock', tone: 'text-success' }
}

/** The one to show first: the one the link names, else the first that can be bought. */
const firstVariant = (p: Product, asked: string | null): ProductVariant | null =>
  p.variants.find((v) => v.id === asked) ?? p.variants.find((v) => v.stock > 0) ?? p.variants[0] ?? null

export function ProductPage() {
  const store = useStore()
  // The breadcrumb's "Shop home" is this page's parent in the route map.
  const crumbHome = useShopBack()?.to ?? '/shop'
  const { productId = '' } = useParams()
  const { addingId, message, addToCart, clearMessage } = useAddToCart()
  const areas = useDeliveryAreas(store.id)
  const [params, setParams] = useSearchParams()
  const [product, setProduct] = useState<Product | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [image, setImage] = useState(0)
  const [quantity, setQuantity] = useState(1)

  // The merchant's meta title and description (product form, or the AI's SEO suggestion) for the tab
  // and search results; without them, the product's own name and description.
  usePageMeta(
    product
      ? {
          title: product.seoTitle?.trim() || `${product.title} | ${store.name}`,
          description: clampDescription(product.seoDescription?.trim() || product.description?.trim() || `${product.title} at ${store.name}.`),
          type: 'product',
          image: product.images[0],
        }
      : null
  )

  const load = useCallback(async () => {
    try {
      setProduct(await catalogApi.get(store.id, productId))
      rememberViewed(store.id, productId)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true)
      else setError(errorMessage(e))
    }
  }, [store.id, productId])

  useEffect(() => {
    setProduct(null)
    setNotFound(false)
    setError(null)
    setImage(0)
    setQuantity(1)
    void load()
  }, [load])

  // The picture of the option the page opens on.
  const loadedId = product?.id
  useEffect(() => {
    if (!product) return
    const own = firstVariant(product, params.get('variant'))?.image
    setImage(Math.max(0, own ? product.images.indexOf(own) : 0))
    // Only when another product arrives: choosing an option sets its own picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId])

  if (notFound) {
    return (
      <div className="rounded-2xl border border-border bg-surface px-6 py-16 text-center">
        <h1 className="title">Product not found</h1>
        <p className="mt-2 text-sm text-text-secondary">It may have been removed.</p>
        <Link to={`/store/${store.slug}/products`} className="mt-4 inline-block text-sm font-semibold text-brand-ink">
          Browse all products
        </Link>
      </div>
    )
  }
  if (error) return <Alert>{error}</Alert>
  if (!product) return <Spinner label="Loading product" />

  // The option chosen is in the address, so a link to the red one opens on the red one.
  const variant = firstVariant(product, params.get('variant'))
  const chosen = variant?.values ?? []
  const stock = variant ? variant.stock : product.stock
  const priced = variant
    ? { ...product, actualPrice: variant.actualPrice, salePrice: variant.salePrice, discountAmount: Math.round((variant.actualPrice - variant.salePrice) * 100) / 100, priceVaries: false }
    : product
  const note = stockNote(stock)
  const maxQty = Math.max(1, stock)

  function choose(option: number, value: string) {
    if (!product) return
    const wanted = chosen.map((c, i) => (i === option ? value : c))
    // Not every size comes in every colour: go to the nearest one that is sold, in stock if there is one.
    const withValue = product.variants.filter((v) => v.values[option] === value)
    const next = chosenVariant(product.variants, wanted) ?? withValue.find((v) => v.stock > 0) ?? withValue[0]
    const p = new URLSearchParams(params)
    p.set('variant', next.id)
    setParams(p, { replace: true, preventScrollReset: true })
    setQuantity((q) => Math.min(q, Math.max(1, next.stock)))
    clearMessage()
    const at = next.image ? product.images.indexOf(next.image) : -1
    if (at >= 0) setImage(at)
  }

  return (
    <div className="flex flex-col gap-10">
      <ShopWayBack className="-mb-8" />
      {/* The way back: each step is a real link, tall enough for a thumb. */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-secondary">
        <Link to={crumbHome} className="inline-flex min-h-11 items-center font-semibold hover:text-text">
          Shop home
        </Link>
        <span aria-hidden="true"> / </span>
        <Link to={`/store/${store.slug}/products?category=${encodeURIComponent(product.category)}`} className="inline-flex min-h-11 items-center font-semibold hover:text-text">
          {product.category}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{product.title}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <div className="flex flex-col gap-3">
          <div className="@container aspect-square overflow-hidden rounded-3xl bg-surface">
            <ProductPhoto src={product.images[image]} title={product.title} alt={product.title} />
          </div>
          {product.images.length > 1 && (
            <ul className="flex flex-wrap gap-2" aria-label="Product pictures">
              {product.images.map((src, i) => (
                <li key={src}>
                  <button
                    onClick={() => setImage(i)}
                    aria-label={`Show picture ${i + 1} of ${product.images.length}`}
                    aria-current={i === image}
                    className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === image ? 'border-brand-ink' : 'border-border'}`}
                  >
                    <ProductPhoto small src={src} title={product.title} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <h1 className="title title-plain">{product.title}</h1>
          <a href="#reviews" className="flex w-fit items-center gap-2 text-sm text-text-secondary hover:text-text">
            <StarRating value={product.averageRating} />
            <span>
              {product.averageRating != null ? `${product.averageRating.toFixed(1)}, ` : ''}
              {product.reviewCount ?? 0} {product.reviewCount === 1 ? 'review' : 'reviews'}
            </span>
          </a>
          <PriceTag product={priced} currency={store.currency} size="lg" />
          <p className={`text-sm font-semibold ${note.tone}`}>{note.text}</p>
          {product.description && <p className="whitespace-pre-line text-sm leading-relaxed text-text-secondary">{product.description}</p>}

          {product.options.map((o, i) => (
            <fieldset key={o.name} className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">{o.name}</legend>
              <div className="flex flex-wrap gap-2">
                {o.values.map((value) => {
                  const state = valueState(product.variants, chosen, i, value)
                  return (
                    <label
                      key={value}
                      className={`relative flex min-h-11 min-w-12 cursor-pointer items-center justify-center rounded-full border px-4 text-sm font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring ${
                        chosen[i] === value ? 'border-text bg-text text-bg' : 'border-border-input hover:bg-subtle'
                      } ${state === 'ok' ? '' : 'line-through decoration-1'} ${state !== 'ok' && chosen[i] !== value ? 'text-text-secondary' : ''}`}
                    >
                      <input type="radio" name={`option-${i}`} value={value} checked={chosen[i] === value} onChange={() => choose(i, value)} className="absolute inset-0 cursor-pointer opacity-0" />
                      {value}
                      {state === 'out' && <span className="sr-only">, sold out</span>}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          ))}

          {message && <Alert tone={message.tone}>{message.text}</Alert>}

          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Quantity" className="flex items-center">
              <button
                aria-label="Decrease quantity"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1 || stock < 1}
                className="h-11 w-11 rounded-l-full border border-border text-lg font-semibold hover:bg-bg disabled:opacity-50"
              >
                -
              </button>
              <output aria-live="polite" className="flex h-11 w-14 items-center justify-center border-y border-border text-sm font-semibold">
                {stock < 1 ? 0 : quantity}
              </output>
              <button
                aria-label="Increase quantity"
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                disabled={quantity >= maxQty || stock < 1}
                className="h-11 w-11 rounded-r-full border border-border text-lg font-semibold hover:bg-bg disabled:opacity-50"
              >
                +
              </button>
            </div>
            <Button className="h-12 flex-1 sm:flex-none sm:px-12" disabled={stock < 1 || addingId === product.id} onClick={() => void addToCart(product, quantity, variant ?? undefined)}>
              {stock < 1 ? 'Sold out' : addingId === product.id ? 'Adding...' : 'Add to cart'}
            </Button>
          </div>
          {/* The line is there from the start, so nothing moves when it arrives. */}
          <p className="min-h-5 text-sm text-text-secondary">{areas && deliverySummary(areas, (n) => formatMoney(n, store.currency))}</p>
        </div>
      </div>

      <RecommendationsSection productId={product.id} heading="You might also like" headingId="similar-heading" />

      <ReviewsSection productId={product.id} onChanged={() => void catalogApi.get(store.id, productId).then(setProduct).catch(() => undefined)} />
    </div>
  )
}
