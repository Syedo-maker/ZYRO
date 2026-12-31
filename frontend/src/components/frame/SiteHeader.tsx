import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { canStartStore, homeLabel, homePath } from '../../lib/navigation'
import { AccountMenu } from '../nav/AccountMenu'
import { buttonStyles } from '../ui/Button'
import { Drawer, DRAWER_LINK } from '../ui/Drawer'
import { Wordmark } from '../ui/Wordmark'
import { BAR, headerLink, ICON_BUTTON } from './frame'

const LINKS = [
  { label: 'Browse shops', to: '/shop' },
  { label: 'Features', to: '/#features' },
  { label: 'Pricing', to: '/#pricing' },
  { label: 'Questions', to: '/#faq' },
]

/**
 * The one header of ZYRO's own pages: home, all shops, sign-in, legal, contact and errors. The same place,
 * the same height and the same words on each, so it is learned once. Signed out it ends in "Log in" and
 * "Start free"; signed in, in their account, which leads to their own home (dashboard, register or Platform). On a small screen the links are in a drawer, and the main button stays in the bar.
 */
export function SiteHeader() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { isLoading, isAuthenticated, user, stores, activeStore } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  const home = signedIn ? homePath(user, stores, activeStore) : '/'
  const mayStart = !isLoading && canStartStore(signedIn ? user : null, stores)
  // On the landing page only: every other page has its own way back home, and a shopper's home is in the links.
  const homeButton = signedIn && pathname === '/' && home !== '/shop' ? home : null

  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-bg print:hidden">
      <div className={BAR}>
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="site-menu" aria-label="Open menu" className={`${ICON_BUTTON} -ml-2.5 lg:hidden`}>
          <Menu aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
        </button>
        <Link to={home} aria-label={signedIn ? 'ZYRO, go to your home page' : 'ZYRO home'} className="inline-flex min-h-11 items-center rounded-control text-2xl">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="ml-5 hidden lg:block">
          <ul role="list" className="flex items-center gap-7">
            {LINKS.map((l) => (
              <li key={l.to}>
                <Link to={l.to} aria-current={pathname === l.to ? 'page' : undefined} className={headerLink(pathname === l.to)}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* Nothing until we know who this is, so a signed-in owner never sees "Log in" flash first. */}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {homeButton && (
            <Link to={homeButton} className={buttonStyles({ variant: 'accent', size: 'sm', className: 'max-sm:hidden' })}>
              {homeLabel(homeButton)}
            </Link>
          )}
          {!isLoading && !signedIn && pathname !== '/login' && (
            <Link to="/login" className={buttonStyles({ variant: 'ghost', size: 'sm', className: 'max-sm:hidden' })}>
              Log in
            </Link>
          )}
          {mayStart && pathname !== '/register' && (
            <Link to="/register" className={buttonStyles({ variant: 'accent', size: 'sm' })}>
              Start free
            </Link>
          )}
          {signedIn && <AccountMenu />}
        </div>
      </div>

      <Drawer id="site-menu" open={open} label="Menu" onClose={() => setOpen(false)}>
        <nav aria-label="Main">
          <ul role="list">
            {LINKS.map((l) => (
              <li key={l.to}>
                <Link to={l.to} aria-current={pathname === l.to ? 'page' : undefined} className={DRAWER_LINK}>
                  {l.label}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/contact" aria-current={pathname === '/contact' ? 'page' : undefined} className={DRAWER_LINK}>
                Contact
              </Link>
            </li>
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          {homeButton && (
            <Link to={homeButton} className={buttonStyles({ variant: 'accent', size: 'lg' })}>
              {homeLabel(homeButton)}
            </Link>
          )}
          {mayStart && (
            <Link to="/register" className={buttonStyles({ variant: 'accent', size: 'lg' })}>
              Start free
            </Link>
          )}
          {!isLoading && !signedIn && (
            <Link to="/login" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>
              Log in
            </Link>
          )}
        </div>
      </Drawer>
    </header>
  )
}
