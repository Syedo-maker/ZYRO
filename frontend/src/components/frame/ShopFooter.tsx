import { Link } from 'react-router-dom'
import { isDemoSlug } from '../../lib/demoStores'
import type { StoreTheme } from '../../lib/storeTheme'
import type { CategoryCount } from '../../types/shop'
import { FeedbackButton } from '../feedback/FeedbackButton'
import { FRAME } from './frame'
import { FooterGroup } from './SiteFooter'

/**
 * The one footer of a shop, in groups named after what a shopper needs: products, and help with an order. The
 * owner's theme chooses how much of it: simple (the groups), detailed (the groups and the shop's own words)
 * or minimal (one line).
 */
export function ShopFooter({ store, categories = [], look = 'simple' }: { store: { name: string; slug: string; description?: string | null; cardPayments?: boolean; pages?: { slug: string; title: string }[] }; categories?: CategoryCount[]; look?: StoreTheme['footerStyle'] }) {
  const base = `/store/${store.slug}`
  const line = (
    <div className={`${FRAME} flex flex-wrap items-center gap-x-5 gap-y-1 py-4 text-xs text-text-secondary [&_a:hover]:text-text [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center`}>
      <span className="mr-auto">{store.name}, powered by <Link to="/">ZYRO</Link></span>
      {/* Only when card payment is really offered: a cash-on-delivery-only shop must not claim it. */}
      {store.cardPayments && <span>Secure checkout by Stripe</span>}
      {look === 'minimal' && <Link to={`${base}/policies`}>Shop policies</Link>}
      <Link to="/privacy">Privacy</Link>
      <Link to="/terms">Terms</Link>
      {/* Demo shops only: early testers tell ZYRO what they think. A real merchant's shop stays the merchant's. */}
      {isDemoSlug(store.slug) && <FeedbackButton tone="footer" />}
    </div>
  )
  if (look === 'minimal') return <footer className="border-t border-border bg-surface print:hidden">{line}</footer>
  return (
    <footer className="border-t border-border bg-surface print:hidden">
      <div className={`${FRAME} grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-[1.6fr_1fr_1fr]`}>
        <div className="col-span-2 flex min-w-0 flex-col gap-3 md:col-span-1">
          <p className="max-w-sm break-words font-serif text-3xl leading-tight">{store.name}</p>
          {look === 'detailed' && store.description && <p className="max-w-sm text-sm text-text-secondary">{store.description}</p>}
        </div>
        <FooterGroup heading="Shop">
          <li><Link to={`${base}/products`}>All products</Link></li>
          {categories.slice(0, 4).map((c) => (
            <li key={c.name}><Link to={`${base}/products?category=${encodeURIComponent(c.name)}`}>{c.name}</Link></li>
          ))}
        </FooterGroup>
        <FooterGroup heading="Help">
          <li><Link to={`${base}/account`}>Your orders</Link></li>
          {(store.pages ?? []).map((p) => <li key={p.slug}><Link to={`${base}/pages/${p.slug}`}>{p.title}</Link></li>)}
          <li><Link to={`${base}/policies`}>Shop policies</Link></li>
        </FooterGroup>
      </div>
      <div className="border-t border-border">{line}</div>
    </footer>
  )
}
