import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { usePageMeta } from '../../lib/pageMeta'

/** What a shopper sees at a shop that is not open. Their orders and the shop's policies stay within reach. */
export function ClosedShop({ store, style }: { store: { name: string; slug: string; logoUrl: string | null }; style?: CSSProperties }) {
  usePageMeta({ title: `${store.name} | ZYRO`, description: `${store.name} is closed right now.`, robots: 'noindex' })
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-bg px-4 py-24 text-center text-text" style={style}>
      {store.logoUrl && <img src={store.logoUrl} alt="" className="h-16 w-16 rounded-md object-cover" />}
      <h1 className="title">{store.name}</h1>
      <p className="text-text-secondary">This shop is closed right now.</p>
      <Link to="/shop" className={buttonStyles({})}>See other shops</Link>
      <nav aria-label="Shop" className="flex flex-wrap justify-center gap-x-6 text-sm">
        <Link to={`/store/${store.slug}/account`} className="inline-flex min-h-11 items-center underline underline-offset-4">Your orders</Link>
        <Link to={`/store/${store.slug}/policies`} className="inline-flex min-h-11 items-center underline underline-offset-4">Shop policies</Link>
      </nav>
    </main>
  )
}
