import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { canStartStore } from '../../lib/navigation'
import { FeedbackButton } from '../feedback/FeedbackButton'
import { Wordmark } from '../ui/Wordmark'
import { FRAME } from './frame'

/** One group of a footer, on ZYRO's pages and in shops: a heading and its links, each tall enough for a thumb. */
export function FooterGroup({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <nav aria-label={heading} className="min-w-0">
      <h2 className="mb-1 text-sm font-semibold">{heading}</h2>
      <ul role="list" className="flex flex-col text-sm text-text-secondary [&_a:hover]:text-text [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:break-words">
        {children}
      </ul>
    </nav>
  )
}

/**
 * The one footer of ZYRO's own pages. The groups are what people come to a footer for: to start, to learn
 * what ZYRO is, to get help. Only links the person can open: no "Log in" for someone signed in, no
 * "Start free" for someone who has a shop. ZYRO's social accounts do not exist yet, so none are shown.
 */
export function SiteFooter() {
  const { isLoading, isAuthenticated, user, stores } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  return (
    <footer className="border-t border-border bg-bg pt-14 [overflow:clip] print:hidden">
      <div className={FRAME}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <p className="col-span-2 max-w-xs font-serif text-3xl leading-tight md:col-span-1">Online shops for small businesses in Pakistan.</p>
          <FooterGroup heading="Get started">
            {!isLoading && canStartStore(signedIn ? user : null, stores) && <li><Link to="/register">Start free</Link></li>}
            <li><Link to="/shop">Browse shops</Link></li>
            {!isLoading && !signedIn && <li><Link to="/login">Log in</Link></li>}
          </FooterGroup>
          <FooterGroup heading="About ZYRO">
            <li><Link to="/#features">Features</Link></li>
            <li><Link to="/#how-it-works">How it works</Link></li>
            <li><Link to="/#pricing">Pricing</Link></li>
          </FooterGroup>
          <FooterGroup heading="Help">
            <li><Link to="/help">Guides</Link></li>
            <li><Link to="/contact">Contact</Link></li>
            <li><FeedbackButton tone="link" /></li>
            <li><Link to="/terms">Terms of Service</Link></li>
            <li><Link to="/privacy">Privacy Policy</Link></li>
          </FooterGroup>
        </div>
        <p className="mt-10 text-sm text-text-muted">&copy; {new Date().getFullYear()} ZYRO. Early access.</p>
      </div>
      {/* The name, as wide as the page, running off the bottom of it. */}
      <div aria-hidden="true" className="pointer-events-none mt-8 select-none text-center">
        <Wordmark className="-mb-[6vw] block text-[31vw] leading-[0.9]" />
      </div>
    </footer>
  )
}
