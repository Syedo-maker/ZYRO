import { Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { ProductPhoto } from '../../components/storefront/ProductPhoto'
import { useStore } from '../../context/StoreContext'
import { Alert } from '../../components/ui/Alert'
import { ProductCard } from '../../components/storefront/ProductCard'
import { ProductGridSkeleton } from '../../components/storefront/ProductGridSkeleton'
import { RecommendationsSection } from '../../components/storefront/RecommendationsSection'
import { lastViewed } from '../../lib/recentlyViewed'
import { errorMessage } from '../../lib/ordersApi'
import { catalogApi } from '../../lib/shopApi'
import { storefrontApi } from '../../lib/storefrontApi'
import { visibleSections, type SectionId } from '../../lib/storeTheme'
import { useAddToCart } from '../../lib/useAddToCart'
import type { Product, ShopCollection } from '../../types/api'
import type { Review } from '../../types/shop'
import { clampDescription, usePageMeta } from '../../lib/pageMeta'
import type { ShopOutlet } from './StorefrontLayout'

// A shop without a published theme keeps exactly the front page it always had.
const DEFAULT_SECTIONS: SectionId[] = ['hero', 'featured', 'categories']

/**
 * The store's front page. With a published theme (Store Themes), the owner chooses which sections
 * appear and in what order, the hero's words and banner, and an about text; all of it is plain text
 * rendered by React, never HTML.
 */
export function StorefrontHome() {
  const store = useStore()
  usePageMeta({ title: store.name, description: clampDescription(store.description || `Shop ${store.name} online on ZYRO.`), image: store.logoUrl ?? undefined })
  const theme = store.theme?.theme ?? null
  const { categories } = useOutletContext<ShopOutlet>()
  const { addingId, addToCart } = useAddToCart()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reviews, setReviews] = useState<(Review & { productTitle: string })[]>([])
  // Recommendations follow the last product this shopper opened here; a first-time visitor has
  // none, so they simply do not see the section.
  const viewedId = lastViewed(store.id)
  const sections = theme ? visibleSections(theme) : DEFAULT_SECTIONS
  const wantsReviews = sections.includes('reviews')
  const wantsCollections = sections.includes('categories')
  const [collections, setCollections] = useState<ShopCollection[]>([])

  useEffect(() => {
    let cancelled = false
    catalogApi
      .list(store.id, { sort: 'newest', limit: 8 })
      .then((r) => !cancelled && setProducts(r.data))
      .catch((e) => !cancelled && setLoadError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [store.id])

  useEffect(() => {
    if (!wantsReviews) return
    let cancelled = false
    storefrontApi
      .featuredReviews(store.id)
      .then((r) => !cancelled && setReviews(r.data))
      .catch(() => !cancelled && setReviews([]))
    return () => {
      cancelled = true
    }
  }, [store.id, wantsReviews])

  useEffect(() => {
    if (!wantsCollections) return
    let cancelled = false
    catalogApi.collections(store.id).then((c) => !cancelled && setCollections(c)).catch(() => undefined) // the page is whole without them
    return () => {
      cancelled = true
    }
  }, [store.id, wantsCollections])

  // A banner is the owner's choice; without one, the newest product with a picture shows what the shop sells.
  const shown = theme?.bannerUrl ? null : products?.find((p) => p.images[0])
  const pictured = Boolean(theme?.bannerUrl) || products === null || Boolean(shown)
  const hero = (
    <section key="hero" aria-labelledby="home-heading" className={`brand-block grid items-stretch overflow-hidden rounded-3xl lg:min-h-96 ${pictured ? 'md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}`}>
      <div className="flex flex-col items-start justify-between gap-8 p-6 sm:p-10 lg:p-12">
        <h1 id="home-heading" className="font-serif text-[clamp(3.25rem,1.9rem+5vw,6.5rem)] font-normal leading-[0.92] tracking-[-0.03em] [overflow-wrap:break-word]">
          {theme?.heroHeadline || store.name}
        </h1>
        {(theme?.heroText || store.description) && <p className="max-w-xl text-lg">{theme?.heroText || store.description}</p>}
        <Link to={`/store/${store.slug}/products`} className={buttonStyles({ className: 'h-14 px-8 text-base' })}>
          Shop all products
        </Link>
      </div>
      {theme?.bannerUrl ? (
        <img src={theme.bannerUrl} alt="" className="aspect-[4/3] h-full w-full object-cover md:aspect-auto" />
      ) : (
        shown && (
          <Link to={`/store/${store.slug}/products/${shown.id}`} aria-label={shown.title} className="relative block aspect-[4/3] -outline-offset-4 md:aspect-auto">
            <img src={shown.images[0]} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />
          </Link>
        )
      )}
    </section>
  )

  const featured = (
    <section key="featured" aria-labelledby="new-heading" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h2 id="new-heading" className="font-serif text-4xl leading-none tracking-tight">
          New arrivals
        </h2>
        <Link to={`/store/${store.slug}/products`} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          See all
        </Link>
      </div>
      {products === null && !loadError && <ProductGridSkeleton count={4} />}
      {products?.length === 0 && (
        <p className="rounded-2xl border border-border bg-surface px-6 py-12 text-center text-sm text-text-secondary">This shop has no products yet. Please check back soon.</p>
      )}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        {products?.map((p) => (
          <ProductCard key={p.id} product={p} currency={store.currency} adding={addingId === p.id} onAdd={(x) => void addToCart(x)} />
        ))}
      </ul>
    </section>
  )

  const collectionList =
    collections.length > 0 ? (
      <section aria-labelledby="col-heading" className="flex flex-col gap-4">
        <h2 id="col-heading" className="font-serif text-4xl leading-none tracking-tight">
          Collections
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.slice(0, 6).map((c) => (
            <li key={c.id}>
              <Link to={`/store/${store.slug}/products?collection=${c.id}`} className="group flex h-full flex-col gap-3 rounded-2xl">
                <span className="@container block aspect-[4/3] overflow-hidden rounded-2xl bg-surface">
                  <ProductPhoto small src={c.image} title={c.title} />
                </span>
                <span className="font-serif text-3xl leading-none tracking-tight group-hover:text-brand-ink">{c.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  const categoryList =
    categories.length > 1 ? (
      <section key="categories" aria-labelledby="cat-heading" className="flex flex-col gap-4">
        <h2 id="cat-heading" className="font-serif text-4xl leading-none tracking-tight">
          Shop by category
        </h2>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {categories.map((c) => (
            <li key={c.name}>
              <Link
                to={`/store/${store.slug}/products?category=${encodeURIComponent(c.name)}`}
                className="group flex h-full flex-col gap-1 rounded-2xl"
              >
                <span className="@container mb-2 block aspect-[4/3] overflow-hidden rounded-2xl bg-surface">
                  <ProductPhoto small src={c.image} title={c.name} />
                </span>
                <span className="break-words font-serif text-3xl leading-none tracking-tight group-hover:text-brand-ink">{c.name}</span>
                <span className="text-sm text-text-secondary">
                  {c.count} {c.count === 1 ? 'product' : 'products'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  const reviewList =
    reviews.length > 0 ? (
      <section key="reviews" aria-labelledby="reviews-heading" className="flex flex-col gap-4">
        <h2 id="reviews-heading" className="font-serif text-4xl leading-none tracking-tight">
          What customers say
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.slice(0, 3).map((r) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
              <span className="flex items-center gap-0.5 text-star" aria-label={`${r.rating} out of 5 stars`}>
                {Array.from({ length: 5 }, (_, i) => (
                  <Star key={i} aria-hidden="true" className="h-4 w-4" fill={i < r.rating ? 'currentColor' : 'none'} strokeWidth={1.75} />
                ))}
              </span>
              <p className="text-sm text-text">{r.comment}</p>
              <p className="mt-auto text-xs text-text-secondary">
                {r.authorName}, on{' '}
                <Link to={`/store/${store.slug}/products/${r.productId}`} className="font-semibold text-brand-ink hover:text-brand-ink-hover">
                  {r.productTitle}
                </Link>
              </p>
            </li>
          ))}
        </ul>
      </section>
    ) : null

  // The owner's own words about the shop; its one-line description is already in the banner.
  const aboutText = theme?.aboutText
  const about = aboutText ? (
    <section key="about" aria-labelledby="about-heading" className="flex flex-col gap-3 rounded-3xl border border-border bg-surface px-6 py-10 sm:px-10">
      <h2 id="about-heading" className="font-serif text-4xl leading-none tracking-tight">
        About {store.name}
      </h2>
      <p className="max-w-2xl whitespace-pre-line text-sm leading-relaxed text-text-secondary">{aboutText}</p>
    </section>
  ) : null

  const blocks: Record<SectionId, React.ReactNode> = { hero, featured, categories: <>{collectionList}{categoryList}</>, reviews: reviewList, about }

  return (
    <div className="flex flex-col gap-12 lg:gap-16">
      {loadError && <Alert>{loadError}</Alert>}
      {sections.map((id) => (
        <div key={id} className="contents">
          {blocks[id]}
          {/* Recommendations stay right after the products, wherever the owner puts them. */}
          {id === 'featured' && viewedId && <RecommendationsSection productId={viewedId} heading="Recommended for you" headingId="reco-heading" />}
        </div>
      ))}
      {!sections.includes('featured') && viewedId && <RecommendationsSection productId={viewedId} heading="Recommended for you" headingId="reco-heading" />}
    </div>
  )
}
