import { useStore } from '../../context/StoreContext'
import { BackLink } from './BackLink'

/**
 * "Back to <shop name>": the way back to the home of the shop being browsed, on its inner pages
 * (product, category, cart, account, sign-in, policies, order placed). The same link for every
 * visitor and role, so a shopper always knows which shop it leads to. A very long name ends in
 * "..." on one line. Only inside a StorefrontLayout.
 */
export function ShopBackLink({ className = '' }: { className?: string }) {
  const store = useStore()
  return <BackLink to={`/store/${store.id}`} label={`Back to ${store.name}`} className={className} truncate />
}
