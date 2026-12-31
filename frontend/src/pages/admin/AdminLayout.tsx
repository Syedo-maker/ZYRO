import { useEffect, useState, Suspense } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import {
  ChartColumn,
  House,
  Megaphone,
  Menu,
  Monitor,
  Package,
  Paintbrush,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Wordmark } from '../../components/ui/Wordmark'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { useAuth } from '../../context/AuthContext'
import { can, MAY_STOCK, type StorePermission } from '../../lib/permissions'
import { usePageMeta } from '../../lib/pageMeta'
import { DeletionNotice } from './DeletionNotice'
import { PauseNotice } from './PauseNotice'
import { FeedbackButton } from '../../components/feedback/FeedbackButton'
import { SessionPending } from '../../components/ui/RequestStates'
import { AccountMenu } from '../../components/nav/AccountMenu'
import { adminParent, dashboardPathFor, homePath } from '../../lib/navigation'
import { findRoute } from '../../lib/routeMap'
import { BackLink } from '../../components/nav/BackLink'
import { StoreSearch } from '../../components/nav/StoreSearch'
import { Spinner } from '../../components/ui/Spinner'

interface NavItem {
  label: string
  to: string
  /** Shown only to someone with this permission in the store (the page would only refuse them). */
  needs?: StorePermission | readonly StorePermission[]
  /** Spending money and changing the store itself are the owner's alone. */
  owner?: boolean
}

interface NavSection extends NavItem {
  icon: LucideIcon
  /** The section's other pages, shown in the sidebar only while the person is in the section. */
  pages?: NavItem[]
}

/** The sidebar: the few places a shop is run from. A section opens to its own pages once you are in it. */
const SECTIONS: NavSection[] = [
  { label: 'Home', to: '/admin/dashboard', icon: House, needs: 'analytics_read' },
  {
    label: 'Orders', to: '/admin/orders', icon: ShoppingBag, needs: 'orders_write',
    pages: [
      { label: 'Returns', to: '/admin/returns', needs: 'orders_write' },
      { label: 'Payments', to: '/admin/payments', needs: 'orders_write' },
      { label: 'Shipping', to: '/admin/shipping', needs: 'orders_write' },
    ],
  },
  {
    label: 'Products', to: '/admin/products', icon: Package,
    pages: [
      { label: 'Stock', to: '/admin/stock', needs: MAY_STOCK },
      { label: 'Collections', to: '/admin/collections', needs: 'products_write' },
      { label: 'Categories', to: '/admin/categories', needs: 'products_write' },
      { label: 'Reviews', to: '/admin/reviews', needs: 'products_write' },
      { label: 'Trends', to: '/admin/trends', needs: 'products_write' },
      { label: 'Voice notes', to: '/admin/voice-notes', needs: 'products_write' },
    ],
  },
  { label: 'Customers', to: '/admin/customers', icon: UserRound, needs: 'orders_write' },
  {
    label: 'Marketing', to: '/admin/marketing', icon: Megaphone, needs: 'discounts_write',
    pages: [{ label: 'Emails', to: '/admin/marketing/emails', needs: 'discounts_write' }],
  },
  {
    label: 'Reports', to: '/admin/reports', icon: ChartColumn, needs: 'analytics_read',
    pages: [{ label: 'Money', to: '/admin/reports/money', needs: 'analytics_read' }],
  },
  {
    label: 'Theme', to: '/admin/theme', icon: Paintbrush, owner: true,
    pages: [{ label: 'Pages and menu', to: '/admin/pages', owner: true }],
  },
  {
    label: 'Settings', to: '/admin/settings', icon: Settings, owner: true,
    pages: [
      { label: 'Ways to pay', to: '/admin/settings/ways-to-pay', owner: true },
      { label: 'Policies', to: '/admin/settings/policies', owner: true },
      { label: 'Team and register', to: '/admin/team', owner: true },
      { label: 'Plan and billing', to: '/admin/billing', owner: true },
      { label: 'Activity', to: '/admin/settings/activity', owner: true },
    ],
  },
]
const PLATFORM: NavSection = {
  label: 'Platform', to: '/admin/platform', icon: ShieldCheck,
  pages: [
    { label: 'Shops', to: '/admin/platform/shops' },
    { label: 'Plan payments', to: '/admin/platform/plan-requests' },
    { label: 'Feedback inbox', to: '/admin/platform/feedback' },
    { label: 'Background jobs', to: '/admin/platform/jobs' },
    { label: 'Market trends', to: '/admin/platform/trends' },
    { label: 'Security', to: '/admin/platform/security' },
  ],
}
/** On a phone these three are always one tap away, beside Menu. */
const PHONE_BAR = ['/admin/dashboard', '/admin/orders', '/admin/products']

const ROW = 'flex min-h-11 items-center gap-3 rounded-full px-3.5 text-sm lg:min-h-9'
const QUIET = 'font-medium text-on-inverse-secondary hover:bg-subtle hover:text-on-inverse'
const BAR = 'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium -outline-offset-2'

function Icon({ of: Of }: { of: LucideIcon }) {
  return <Of aria-hidden="true" className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
}

export function AdminLayout() {
  const { isLoading, isAuthenticated, sessionError, stores, activeStore, user } = useAuth()
  const location = useLocation()
  usePageMeta({ title: `${findRoute(location.pathname)?.entry.title ?? 'Dashboard'} | ZYRO`, description: 'Your ZYRO dashboard.', robots: 'noindex' })
  // On a phone or tablet the sidebar is a drawer; it closes on every navigation and on Escape.
  const [menuOpen, setMenuOpen] = useState(false)
  // Closing the drawer when the page changes is syncing it with the router, an outside system.
  useEffect(() => setMenuOpen(false), [location.pathname])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  if (isLoading || sessionError) return <SessionPending label="Loading your dashboard" />
  // Back to the same page after signing in: an approver opening an emailed review link lands on it.
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  // Being signed in is not the same as having a shop. A shopper has no shop to manage, and every
  // panel here would show them an error, so they are sent to the shopper side instead. This is only
  // about not showing somebody a useless screen: the server refuses them either way, per request.
  // A platform admin without a shop of their own may still use the platform pages and their account.
  if (stores.length === 0 && !(user?.platformAdmin && /^\/admin\/(platform|account)/.test(location.pathname))) return <Navigate to="/shop" replace />

  // The way back from an inner page to its fixed parent. A list that opened the page passes its own
  // filters along (state.list), so going back returns to the same view.
  const parent = adminParent(location.pathname, activeStore ? dashboardPathFor(activeStore) : null)
  const listQuery = (location.state as { list?: string } | null)?.list

  // The shop's pages only for someone with a shop: a platform admin without one would be sent to
  // the shop list by each of them.
  const allowed = (i: NavItem) => !!activeStore && (!i.needs || can(activeStore, i.needs)) && (!i.owner || activeStore.role === 'owner')
  const sections: NavSection[] = [
    ...SECTIONS.filter(allowed).map((s) => ({ ...s, pages: s.pages?.filter(allowed) })),
    ...(user?.platformAdmin ? [PLATFORM] : []),
  ]
  const phoneBar = sections.filter((s) => PHONE_BAR.includes(s.to))
  // The page in the menu the person is on, or on an inner page of. The longest address that fits wins.
  const here = location.pathname === '/admin/upgrade' ? '/admin/billing' : location.pathname
  const current = sections.flatMap((s) => [s, ...(s.pages ?? [])]).map((i) => i.to).filter((to) => here === to || here.startsWith(`${to}/`)).sort((a, b) => b.length - a.length)[0]

  return (
    <div className="min-h-screen bg-bg lg:flex">
      {/* The drawer's backdrop, on a phone or tablet only. */}
      {menuOpen && <div aria-hidden="true" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-[var(--z-drawer)] bg-black/50 lg:hidden" />}

      <aside
        id="admin-sidebar"
        className={`fixed inset-y-0 left-0 z-[var(--z-drawer)] flex w-[264px] flex-col overflow-y-auto border-r border-border bg-inverse p-3 print:hidden lg:sticky lg:top-0 lg:h-screen lg:w-[220px] lg:shrink-0 ${
          menuOpen ? '' : 'max-lg:invisible max-lg:-translate-x-full'
        }`}
      >
        <div className="mb-2 flex min-h-11 items-center justify-between pl-3">
          {/* The logo goes to this person's home: Home, the register for a Cashier, or Platform. */}
          <Link to={homePath(user, stores, activeStore)} aria-label="ZYRO, go to your home page" className="rounded-control">
            <Wordmark className="text-2xl text-on-inverse" />
          </Link>
          <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="grid h-11 w-11 place-items-center rounded-control text-on-inverse-secondary hover:bg-subtle lg:hidden">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label="Dashboard">
          <ul role="list" className="flex flex-col gap-0.5">
            {sections.map((section) => {
              const open = section.to === current || section.pages?.some((p) => p.to === current)
              return (
                <li key={section.to}>
                  <Link
                    to={section.to}
                    aria-current={section.to === current ? 'page' : undefined}
                    className={`${ROW} ${section.to === current ? 'bg-brand font-bold text-on-brand' : open ? 'font-bold text-on-inverse hover:bg-subtle' : QUIET}`}
                  >
                    <Icon of={section.icon} />
                    {section.label}
                  </Link>
                  {open && !!section.pages?.length && (
                    <ul role="list" className="my-0.5 flex flex-col">
                      {section.pages.map((page) => (
                        <li key={page.to}>
                          <Link to={page.to} aria-current={page.to === current ? 'page' : undefined} className={`${ROW} pl-[43px] ${page.to === current ? 'bg-brand font-bold text-on-brand' : QUIET}`}>
                            {page.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="mt-4 flex flex-col border-t border-border pt-3 lg:mt-auto">
          {/* The same tab for both: the register and the storefront each have their own way back here. */}
          {activeStore && (
            <Link to={`/pos/${activeStore.id}`} className={`${ROW} ${QUIET}`}>
              <Icon of={Monitor} />
              Open register
            </Link>
          )}
          {activeStore && (
            <Link to={`/store/${activeStore.slug}`} className={`${ROW} ${QUIET}`}>
              <Icon of={Store} />
              View your shop
            </Link>
          )}
          <FeedbackButton tone="menu" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[var(--z-sticky)] flex h-16 items-center justify-between gap-3 border-b border-border bg-inverse px-4 print:hidden lg:px-8">
          <div className="min-w-0 flex-1 truncate font-semibold">{activeStore?.name ?? (user?.platformAdmin ? 'ZYRO' : 'No shop yet')}</div>
          {activeStore && <StoreSearch storeId={activeStore.id} />}
          <AccountMenu inDashboard>
            <Link to="/shop" className="flex min-h-10 items-center rounded-control px-3 text-sm font-medium hover:bg-subtle">
              Browse shops
            </Link>
            <div className="flex min-h-10 items-center justify-between px-3 text-sm font-medium">
              Appearance
              <ThemeToggle />
            </div>
          </AccountMenu>
        </header>
        <main className="min-w-0 flex-1 p-4 pb-24 print:p-0 lg:p-8">
          {/* On a wide screen the page stays centred; the Theme page's preview uses the full width. */}
          <div className={location.pathname === '/admin/theme' ? '' : 'mx-auto w-full max-w-6xl'}>
            {activeStore?.deleteAt && <DeletionNotice shop={activeStore} />}
            {activeStore?.pausedReason && <PauseNotice shop={activeStore} />}
            {parent && <BackLink to={listQuery ? `${parent.to}?${listQuery}` : parent.to} label={parent.label} className="mb-5" />}
            {/* Only the page area waits while a page's code loads, so the header, menu and sidebar stay put. */}
            <Suspense fallback={<div className="flex justify-center py-16"><Spinner label="Loading" /></div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] flex border-t border-border bg-inverse pb-[env(safe-area-inset-bottom)] print:hidden lg:hidden">
        <nav aria-label="Main pages" className="contents">
          {phoneBar.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `${BAR} ${isActive ? 'text-brand-ink' : 'text-on-inverse-muted'}`}>
              <Icon of={item.icon} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="admin-sidebar" className={`${BAR} text-on-inverse-muted`}>
          <Icon of={Menu} />
          Menu
        </button>
      </div>
    </div>
  )
}
