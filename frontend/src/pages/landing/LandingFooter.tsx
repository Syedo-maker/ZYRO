import { Link } from 'react-router-dom'
import { Wordmark } from '../../components/ui/Wordmark'
import { FeedbackButton } from '../../components/feedback/FeedbackButton'
import { useAuth } from '../../context/AuthContext'
import { canStartStore } from '../../lib/navigation'

/**
 * The footer. Zyro is in early access and says so. Contact details that do not exist yet are left out
 * here; the Contact page says which ones are still to come.
 *
 * The social icons link nowhere yet, so they are not rendered at all. An icon that does nothing is
 * worse than an absent one, and inventing accounts we do not have would be the same kind of fiction
 * as a fake testimonial.
 */
const COLUMNS: { heading: string; links: { label: string; to: string; external?: boolean }[] }[] = [
  {
    heading: 'Product',
    links: [
      { label: 'Features', to: '#features' },
      { label: 'How it works', to: '#how-it-works' },
      { label: 'Pricing', to: '#pricing' },
      { label: 'Questions', to: '#faq' },
    ],
  },
  {
    heading: 'Get started',
    links: [
      { label: 'Start your store free', to: '/register' },
      { label: 'Browse stores', to: '/shop' },
      { label: 'Log in', to: '/login' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Terms of Service', to: '/terms' },
      { label: 'Privacy Policy', to: '/privacy' },
      { label: 'Contact', to: '/contact' },
    ],
  },
]

export function LandingFooter() {
  const { isLoading, isAuthenticated, user, stores } = useAuth()
  const signedIn = !isLoading && isAuthenticated
  // Only links the person can open: "Log in" for someone signed out, "Start your store free" for
  // someone sign-up lets in (it sends anyone with a store, and a platform admin, to their home).
  const shown = (to: string) => (to === '/login' ? !signedIn : to === '/register' ? canStartStore(signedIn ? user : null, stores) : true)
  return (
    <footer className="bg-bg pt-16 [overflow:clip]">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <p className="max-w-xs font-serif text-3xl leading-tight text-on-inverse">
              Online shops for small businesses in Pakistan.
            </p>
            <FeedbackButton tone="inverse" className="mt-3" />
          </div>

          {COLUMNS.map((column) => (
            <nav key={column.heading} aria-label={column.heading}>
              <h2 className="text-sm font-semibold text-on-inverse">{column.heading}</h2>
              <ul role="list" className="mt-4 flex flex-col gap-2.5">
                {column.links.filter((link) => shown(link.to)).map((link) => (
                  <li key={link.label}>
                    {link.to.startsWith('#') ? (
                      <a href={link.to} className="text-sm text-on-inverse-secondary hover:text-on-inverse">
                        {link.label}
                      </a>
                    ) : (
                      <Link to={link.to} className="text-sm text-on-inverse-secondary hover:text-on-inverse">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-start gap-3 border-t border-border pt-6 text-sm text-on-inverse-muted sm:flex-row sm:items-center sm:justify-between">
          <p>ZYRO is in early access.</p>
          <p>&copy; 2026 ZYRO. All rights reserved.</p>
        </div>
      </div>
      {/* The name, as wide as the page, running off the bottom of it. */}
      <div aria-hidden="true" className="pointer-events-none mt-10 select-none text-center">
        <Wordmark className="-mb-[6vw] block text-[31vw] leading-[0.9] text-on-inverse" />
      </div>
    </footer>
  )
}
