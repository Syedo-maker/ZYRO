import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ZyroBar } from '../../components/frame/ZyroBar'
import { buttonStyles } from '../../components/ui/Button'
import { usePageMeta } from '../../lib/pageMeta'
import { ownDomain } from '../../lib/shopDomain'

/** What a shopper sees at a shop that is not open. Their orders and the shop's policies stay within reach. */
export function ClosedShop({ store, style }: { store: { name: string; slug: string; logoUrl: string | null }; style?: CSSProperties }) {
  usePageMeta({ title: `${store.name}`, description: `${store.name} is closed right now.`, robots: 'noindex' })
  return (
    <div className="flex min-h-screen flex-col bg-bg text-text" style={style}>
    <ZyroBar />
    <main id="main" className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-24 text-center">
      {store.logoUrl && <img src={store.logoUrl} alt="" className="h-16 w-16 rounded-md object-cover" />}
      <h1 className="title">{store.name}</h1>
      <p className="text-text-secondary">This shop is closed right now.</p>
      {!ownDomain() && <Link to="/shop" className={buttonStyles({})}>Browse shops</Link>}
      <nav aria-label="Shop" className="flex flex-wrap justify-center gap-x-6 text-sm">
        <Link to={`/store/${store.slug}/account`} className="inline-flex min-h-11 items-center underline underline-offset-4">Your orders</Link>
        <Link to={`/store/${store.slug}/policies`} className="inline-flex min-h-11 items-center underline underline-offset-4">Shop policies</Link>
      </nav>
    </main>
    </div>
  )
}
