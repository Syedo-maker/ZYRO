import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { dashboardPathFor, homePath, menuLabel, PLATFORM_LINKS } from '../../lib/navigation'

/**
 * The signed-in person's name, which opens a short menu (Prompt 9, Issue 3): their dashboard, their
 * store as shoppers see it, Settings (owner), their other stores, and Sign out. A platform admin also
 * gets Platform, Feedback inbox and Security. Everything listed comes from the user's own store list,
 * so it can never lead to another
 * store's dashboard; the server checks every page again anyway.
 *
 * A disclosure, not an ARIA menu: a real button with aria-expanded, and plain links inside, so Tab,
 * Enter and screen readers work as usual. Escape and a click outside close it, and Escape puts focus
 * back on the button. `children` are extra entries a page adds above Sign out. `inDashboard`
 * leaves out what the dashboard's own sidebar already shows (Home, the storefront, Settings).
 */
export function AccountMenu({ tone = 'default', inDashboard = false, children }: { tone?: 'default' | 'inverse'; inDashboard?: boolean; children?: ReactNode }) {
  const { user, stores, activeStore, chooseStore, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [open])

  if (!user) return null
  const name = user.name?.trim() || user.email
  const initial = name.charAt(0).toUpperCase()
  const home = homePath(user, stores, activeStore)
  const isOwner = activeStore?.role === 'owner'
  const others = stores.filter((s) => s.id !== activeStore?.id)
  const close = () => setOpen(false)
  const item = 'block rounded-control px-3 py-2.5 text-sm font-medium text-text hover:bg-subtle focus-visible:outline-2 focus-visible:outline-ring'

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        className={`flex min-h-11 max-w-[14rem] items-center gap-2 rounded-control py-1 pl-1 pr-2 text-sm font-semibold transition-colors ${
          tone === 'inverse' ? 'text-on-inverse hover:bg-on-inverse/10' : 'text-text hover:bg-subtle'
        }`}
      >
        <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-subtle text-sm font-semibold text-text">
          {initial}
        </span>
        <span className="sr-only">Account menu for </span>
        {/* On a phone only the initial shows, so the header stays one row; the name is still read out. */}
        <span className="sr-only sm:not-sr-only sm:truncate">{name}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={panel}
          id={id}
          className="absolute right-0 top-full z-[var(--z-drawer)] mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface p-2 text-left shadow-lg"
        >
          <p className="truncate px-3 pb-2 pt-1 text-xs text-text-muted">{user.email}</p>
          <ul role="list" className="flex flex-col">
            {!inDashboard && home !== pathname && (
              <li>
                <Link to={home} onClick={close} className={item}>
                  {menuLabel(home)}
                </Link>
              </li>
            )}
            {!inDashboard && activeStore && (
              <li>
                <Link to={`/store/${activeStore.slug}`} onClick={close} className={item}>
                  View {activeStore.name}
                </Link>
              </li>
            )}
            {activeStore && (
              <li>
                <Link to="/admin/account" onClick={close} className={item}>
                  Your account
                </Link>
              </li>
            )}
            {!inDashboard && isOwner && (
              <li>
                <Link to="/admin/settings" onClick={close} className={item}>
                  Settings
                </Link>
              </li>
            )}
            {/* A platform admin always has their own pages here, on every page with this menu. */}
            {user.platformAdmin &&
              PLATFORM_LINKS.filter((l) => inDashboard || l.to !== home).map((l) => (
                <li key={l.to}>
                  <Link to={l.to} onClick={close} className={item}>
                    {l.label}
                  </Link>
                </li>
              ))}
            {others.length > 0 && (
              <li className="mt-1 border-t border-border pt-1">
                <p className="px-3 pb-1 pt-1.5 text-xs font-semibold text-text-muted">Switch shop</p>
                <ul role="list">
                  {others.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        className={`${item} w-full text-left`}
                        onClick={() => {
                          chooseStore(s.id)
                          close()
                          navigate(dashboardPathFor(s))
                        }}
                      >
                        {s.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            )}
            {children && <li className="mt-1 border-t border-border pt-1">{children}</li>}
            <li className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                className={`${item} w-full text-left`}
                onClick={() => {
                  close()
                  // From the dashboard or the register, back to its login page; on a public page (a storefront, /shop), stay put.
                  void logout().then(
                    () => {
                      if (pathname.startsWith('/admin')) navigate('/login', { replace: true })
                      else if (pathname.startsWith('/pos')) navigate('/pos/login', { replace: true })
                    },
                    () => undefined,
                  )
                }}
              >
                Log out
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  )
}
