import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { backLabel, homePath, ownStore, shopHome } from '../../lib/navigation'
import { ownDomain } from '../../lib/shopDomain'
import { isStudioPreview } from '../../lib/themePreview'
import { Wordmark } from '../ui/Wordmark'
import { FRAME } from './frame'

/**
 * ZYRO's own thin bar above every shop, always black and lime whatever the shop wears: the one way from a
 * shop to all the others and, for someone who works on ZYRO (the shop's team, another shop's, a platform
 * admin), back to their own home. Built from the signed-in person's own list of shops, so nobody is ever
 * offered somebody else's dashboard; the server checks every page again anyway.
 */
export function ZyroBar({ storeId, closed = false }: { storeId?: string; closed?: boolean }) {
  const { isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  const home = !signedIn || isStudioPreview() ? null : storeId ? shopHome(user, stores, activeStore, storeId) : homePath(user, stores, activeStore)
  const mine = home !== null && ownStore(stores, storeId) !== null
  // On its own domain a shop is only itself; its team keeps the way back.
  if (ownDomain() && !mine) return null
  const link = 'inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-text-secondary hover:text-text'
  return (
    <nav aria-label="ZYRO" className="zyro-bar print:hidden">
      <div className={`${FRAME} flex min-h-11 flex-wrap items-center gap-x-5 text-sm`}>
        <Link to={signedIn ? homePath(user, stores, activeStore) : '/'} aria-label={signedIn ? 'ZYRO, go to your home page' : 'ZYRO home'} className="inline-flex min-h-11 items-center text-base">
          <Wordmark />
        </Link>
        <Link to="/shop" className={link}>Browse shops</Link>
        {mine && closed && <p className="text-text-secondary max-md:order-last max-md:w-full max-md:pb-2 md:ml-auto">Your shop is closed. Only your team can see it.</p>}
        {home && home !== '/shop' && (
          <Link to={home} className={`${link} ml-auto !text-accent-ink hover:underline ${mine && closed ? 'md:ml-0' : ''}`}>
            {backLabel(home)}
          </Link>
        )}
      </div>
    </nav>
  )
}
