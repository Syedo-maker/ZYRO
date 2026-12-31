import type { ReactNode } from 'react'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

/** For the keyboard: past the header, straight to the page. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[var(--z-toast)] focus:rounded-full focus:bg-accent focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-on-accent"
    >
      Skip to content
    </a>
  )
}

/** The frame of every ZYRO page outside a shop and the dashboard. `footer` is off where a form is the whole page (sign-in). */
export function SiteFrame({ children, footer = true }: { children: ReactNode; footer?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <SkipLink />
      <SiteHeader />
      <main id="main" className="flex-1">{children}</main>
      {footer && <SiteFooter />}
    </div>
  )
}
