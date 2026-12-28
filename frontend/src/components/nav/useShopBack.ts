import { useLocation } from 'react-router-dom'
import { useStore } from '../../context/StoreContext'
import { shopBack } from '../../lib/routeMap'

/** The way back on this shop page, from the route map: the shop's home, or the row's fixed parent. */
export function useShopBack(): { to: string; label: string } | null {
  const { pathname } = useLocation()
  const store = useStore()
  return shopBack(pathname, store.name)
}
