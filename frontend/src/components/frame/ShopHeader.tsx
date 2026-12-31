import { useEffect, useState } from 'react'
import { Menu, ShoppingBag, UserRound } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { useStore } from '../../context/StoreContext'
import { ownStore } from '../../lib/navigation'
import type { CategoryCount } from '../../types/shop'
import { AccountMenu } from '../nav/AccountMenu'
import { SearchBox } from '../storefront/SearchBox'
import { Drawer, DRAWER_LINK, DRAWER_SMALL_LINK } from '../ui/Drawer'
import { BAR, FRAME, ICON_BUTTON } from './frame'

/** How many categories the row under the header names; the menu and the product list have them all. */
const IN_ROW = 8

function CartLink() {
  const { slug } = useStore()
  const { itemCount } = useCart()
  return (
    <Link
      to={`/store/${slug}/cart`}
      aria-label={`Cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-text hover:bg-subtle sm:px-4"
    >
      <span className="relative">
        <ShoppingBag aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
        {itemCount > 0 && (
          <span className="absolute -right-2.5 -top-2 min-w-5 rounded-full bg-brand px-1 text-center text-xs font-bold leading-5 text-on-brand">{itemCount}</span>
        )}
      </span>
      <span className="max-sm:sr-only sm:ml-1">Cart</span>
    </Link>
  )
}

function AccountLink() {
  const { id: storeId, slug } = useStore()
  const { isAuthenticated, isLoading, user, stores } = useAuth()
  if (isLoading) return null
  // The owner or staff of this shop is not one of its shoppers: their name opens the account menu instead
  // of the shopper's account page, which would ask them to log in. The same for a platform admin.
  if (ownStore(stores, storeId) || user?.platformAdmin) return <AccountMenu />
  return (
    <Link
      to={isAuthenticated ? `/store/${slug}/account` : `/store/${slug}/account/login`}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-text hover:bg-subtle sm:px-4"
    >
      <UserRound aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
      <span className="max-w-32 truncate max-sm:sr-only">{isAuthenticated ? (user?.name?.split(' ')[0] ?? 'Your account') : 'Log in'}</span>
    </Link>
  )
}

/** Where the shopper is in the shop's own list: a category, every product, or neither (a search, another page). */
function usePlace() {
  const { slug } = useStore()
  const { pathname, search } = useLocation()
  const params = new URLSearchParams(search)
  const inList = pathname === `/store/${slug}/products`
  const category = inList ? params.get('category') : null
  return { category, all: inList && !category && !params.get('q') && !params.get('collection') }
}

/** The categories in one row under the header, the one being browsed marked. It slides sideways on a phone. */
export function CategoryRow({ categories }: { categories: CategoryCount[] }) {
  const { slug } = useStore()
  const place = usePlace()
  // One category is the same list as every product: nothing to choose, so no row.
  if (categories.length < 2) return null
  const link = (active: boolean) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold ${active ? 'bg-text text-bg' : 'text-text-secondary hover:bg-subtle hover:text-text'}`
  return (
    <nav aria-label="Categories" className="border-b border-border bg-surface print:hidden">
      <ul role="list" className={`${FRAME} flex gap-1 overflow-x-auto py-1 [scrollbar-width:none]`}>
        <li className="-ml-1 sm:-ml-4"><Link to={`/store/${slug}/products`} aria-current={place.all ? 'page' : undefined} className={link(place.all)}>All products</Link></li>
        {categories.slice(0, IN_ROW).map((c) => (
          <li key={c.name}>
            <Link to={`/store/${slug}/products?category=${encodeURIComponent(c.name)}`} aria-current={place.category === c.name ? 'page' : undefined} className={link(place.category === c.name)}>
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** On a phone the header steps aside while the shopper scrolls down through products, and is back at the first move up. */
function useStepsAside(): boolean {
  const [away, setAway] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const now = window.scrollY
      if (Math.abs(now - last) < 8) return
      setAway(now > last && now > 240)
      last = now
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return away
}

/**
 * The one header of a shop: its name, a search that is always in reach, the account and the cart, in that
 * order on every page. On a small screen the menu holds the categories, products first. `quiet` is for
 * checkout: the shop's name and the cart, and nothing to wander off to.
 */
export function ShopHeader({ logoUrl, categories, quiet }: { logoUrl: string | null; categories: CategoryCount[]; quiet: boolean }) {
  const store = useStore()
  const place = usePlace()
  const [open, setOpen] = useState(false)
  const away = useStepsAside()
  const base = `/store/${store.slug}`
  return (
    <header className={`sticky top-0 z-[var(--z-sticky)] border-b border-border bg-surface transition-transform duration-200 focus-within:translate-y-0 print:hidden motion-reduce:transition-none ${away && !open ? 'max-sm:-translate-y-full' : ''}`}>
      <div className={BAR}>
        {!quiet && (
          <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="shop-menu" aria-label="Open menu" className={`${ICON_BUTTON} -ml-2.5 lg:hidden`}>
            <Menu aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
          </button>
        )}
        <Link to={base} className="flex min-h-11 min-w-0 items-center gap-3 font-display text-xl font-extrabold tracking-tight text-text sm:max-w-64 sm:text-2xl lg:max-w-80">
          {logoUrl && <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />}
          <span className="truncate">{store.name}</span>
        </Link>
        {!quiet && <div className="hidden min-w-0 flex-1 sm:block lg:mx-4"><SearchBox id="store-search" /></div>}
        <div className="ml-auto flex shrink-0 items-center max-sm:-mr-2.5 sm:-mr-4">
          {!quiet && <AccountLink />}
          <CartLink />
        </div>
      </div>
      {!quiet && <div className={`${FRAME} pb-3 sm:hidden`}><SearchBox id="store-search-phone" /></div>}

      <Drawer id="shop-menu" open={open} label={`${store.name} menu`} onClose={() => setOpen(false)}>
        <nav aria-label="Shop menu" className="flex flex-1 flex-col gap-8">
          <ul role="list">
            <li><Link to={`${base}/products`} aria-current={place.all ? 'page' : undefined} className={DRAWER_LINK}>All products</Link></li>
            {categories.map((c) => (
              <li key={c.name}>
                <Link to={`${base}/products?category=${encodeURIComponent(c.name)}`} aria-current={place.category === c.name ? 'page' : undefined} className={DRAWER_LINK}>
                  <span className="min-w-0 break-words">{c.name}</span>
                  <span aria-hidden="true" className="font-sans text-sm tabular-nums text-text-secondary">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
          <ul role="list" className="mt-auto flex flex-col">
            <li><Link to={`${base}/account`} className={DRAWER_SMALL_LINK}>Your orders</Link></li>
            <li><Link to={`${base}/policies`} className={DRAWER_SMALL_LINK}>Shop policies</Link></li>
            <li><Link to="/shop" className={DRAWER_SMALL_LINK}>Browse shops</Link></li>
          </ul>
        </nav>
      </Drawer>
    </header>
  )
}
