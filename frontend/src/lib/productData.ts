import type { Product } from '../types/api'

/** A product in schema.org's words, for search engines: each option with its price and whether it can be bought. */
export function productData(product: Product, shop: { name: string; currency: string; slug: string }, origin: string) {
  const base = `${origin}/store/${shop.slug}`
  const url = `${base}/products/${product.id}`
  const offer = (o: { price: number; stock: number; url: string; sku?: string | null }) => ({
    '@type': 'Offer',
    price: o.price.toFixed(2),
    priceCurrency: shop.currency,
    availability: `https://schema.org/${o.stock > 0 ? 'InStock' : 'OutOfStock'}`,
    itemCondition: 'https://schema.org/NewCondition',
    url: o.url,
    ...(o.sku ? { sku: o.sku } : {}),
    seller: { '@type': 'Organization', name: shop.name },
  })
  const crumbs = [
    { name: shop.name, item: base },
    ...(product.category ? [{ name: product.category, item: `${base}/products?category=${encodeURIComponent(product.category)}` }] : []),
    { name: product.title, item: url },
  ]
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        '@id': url,
        name: product.title,
        ...(product.description ? { description: product.description } : {}),
        ...(product.images.length ? { image: product.images.map((i) => new URL(i, origin).href) } : {}),
        ...(product.sku ? { sku: product.sku } : {}),
        brand: { '@type': 'Brand', name: shop.name },
        offers: product.variants.length
          ? product.variants.map((v) => offer({ price: v.salePrice, stock: v.stock, url: `${url}?variant=${v.id}`, sku: v.sku }))
          : offer({ price: product.salePrice, stock: product.stock, url }),
        // Google refuses a rating without at least one review.
        ...(product.reviewCount && product.averageRating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.averageRating, reviewCount: product.reviewCount } } : {}),
      },
      { '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })) },
    ],
  }
}
