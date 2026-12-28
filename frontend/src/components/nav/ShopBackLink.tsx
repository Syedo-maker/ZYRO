import { useStore } from '../../context/StoreContext'
import { BackLink } from './BackLink'
import { useShopBack } from './useShopBack'

/**
 * "Back to ..." on a shop page, as the route map gives it: "Back to <shop name>" on the inner pages
 * (product, category, cart, account, sign-in, policies, the end of checkout), "Back to cart" on
 * checkout, "Back to your orders" on one order. A very long shop name ends in "..." on one line.
 * Only inside a StorefrontLayout.
 */
export function ShopBackLink({ className = '' }: { className?: string }) {
  const store = useStore()
  const back = useShopBack()
  if (!back) return null
  return <BackLink to={back.to} label={back.label} className={className} truncate={back.label === `Back to ${store.name}`} />
}
