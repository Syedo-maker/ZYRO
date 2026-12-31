import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Wordmark } from '../../components/ui/Wordmark'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'
import { homeLabel as labelFor, homePath } from '../../lib/navigation'

const LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'FAQ', href: '#faq' },
]

/**
 * The landing page's own navigation.
 *
 * On a phone the links collapse into a disclosure button. The menu is a real button with
 * `aria-expanded` and `aria-controls`, closes on Escape, and the links inside it are ordinary
 * anchors, so keyboard and screen-reader users get the same navigation as everyone else.
 */
export function LandingNav() {
  const [open, setOpen] = useState(false)
  const { isLoading, isAuthenticated, stores, activeStore, user } = useAuth()
  // Signed in: one way back to where they belong, instead of "Log in" and "Start free" (Prompt 9):
  // the dashboard for an owner or Manager, the register for a Cashier, Platform for a platform admin
  // with no store, and the shop directory for a shopper (lib/navigation.ts).
  const signedIn = !isLoading && isAuthenticated
  const home = signedIn ? homePath(user, stores, activeStore) : null
  const homeLabel = home ? labelFor(home) : ''

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-bg">
      <nav aria-label="Main" className="mx-auto flex w-full max-w-7xl items-center gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link to="/" className="text-2xl text-on-inverse">
          <Wordmark />
        </Link>

        <ul role="list" className="ml-6 hidden items-center gap-6 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="rounded text-sm font-medium text-on-inverse-secondary transition-colors hover:text-on-inverse focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        {/* Nothing until we know who this is, so a signed-in owner never sees "Log in" flash first. */}
        <div className="ml-auto hidden items-center gap-3 lg:flex">
          {isLoading ? null : home ? (
            <Link
              to={home}
              className={buttonStyles({ variant: 'accent', size: 'sm' })}
            >
              {homeLabel}
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className={buttonStyles({ variant: 'ghost', size: 'sm' })}
              >
                Log in
              </Link>
              <Link
                to="/register"
                className={buttonStyles({ variant: 'accent', size: 'sm' })}
              >
                Start free
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="landing-mobile-menu"
          className="ml-auto grid h-11 w-11 place-items-center rounded-control text-on-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:hidden"
        >
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          {open ? <X aria-hidden="true" className="h-6 w-6" /> : <Menu aria-hidden="true" className="h-6 w-6" />}
        </button>
      </nav>

      {open && (
        <div id="landing-mobile-menu" className="border-t border-border lg:hidden">
          <ul role="list" className="mx-auto flex w-full max-w-7xl flex-col px-4 py-2 sm:px-6">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a onClick={() => setOpen(false)} href={l.href} className="block rounded px-2 py-3 text-sm font-medium text-on-inverse-secondary">
                  {l.label}
                </a>
              </li>
            ))}
            <li className="mt-1 flex gap-3 px-2 pb-3 pt-2">
              {isLoading ? null : home ? (
                <Link to={home} onClick={() => setOpen(false)} className={buttonStyles({ variant: 'accent' })}>
                  {homeLabel}
                </Link>
              ) : (
                <>
                  <Link to="/login" onClick={() => setOpen(false)} className={buttonStyles({ variant: 'secondary' })}>
                    Log in
                  </Link>
                  <Link to="/register" onClick={() => setOpen(false)} className={buttonStyles({ variant: 'accent' })}>
                    Start free
                  </Link>
                </>
              )}
            </li>
          </ul>
        </div>
      )}
    </header>
  )
}
