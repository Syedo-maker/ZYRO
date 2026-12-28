import { useAuth } from '../../context/AuthContext'
import { useStore } from '../../context/StoreContext'
import { backLabel, browsingHome, dashboardPathFor, ownStore } from '../../lib/navigation'
import { isStudioPreview } from '../../lib/themePreview'
import { BackLink } from './BackLink'
import { ShopBackLink } from './ShopBackLink'

/**
 * The way back from a product page, in this order: "Back to <shop name>", "Back to all shops", and
 * the person's own home (dashboard, register or Platform) only for a role that has one. A visitor
 * or a shopper gets the first two only. Only inside a StorefrontLayout.
 */
export function ShopWayBack({ className = '' }: { className?: string }) {
  const store = useStore()
  const { stores, activeStore, isLoading, user } = useAuth()
  const mine = ownStore(stores, store.id)
  const home = isLoading || isStudioPreview() ? null : mine ? dashboardPathFor(mine) : browsingHome(user, stores, activeStore)
  return (
    <nav aria-label="Way back" className={`flex min-w-0 flex-wrap items-center gap-x-5 ${className}`}>
      <ShopBackLink />
      <BackLink to="/shop" label={backLabel('/shop')} />
      {home && home !== '/shop' ? <BackLink to={home} label={backLabel(home)} /> : null}
    </nav>
  )
}
