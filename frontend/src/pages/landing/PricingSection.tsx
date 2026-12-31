import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { plansApi } from '../../lib/billingApi'
import { canStartStore } from '../../lib/navigation'
import { landingPaymentsNote, landingPlanLink, type PaymentsAvailable } from '../../lib/planButtons'
import { useAuth } from '../../context/AuthContext'
import type { PlanInfo } from '../../types/billing'

/**
 * Pricing, read from the same `/plans` endpoint the billing page uses, so this section cannot drift
 * from what a merchant is actually charged. Nothing here is typed in by hand.
 *
 * On currency: card payments are charged in **US dollars** through Stripe, so the dollar figure is the
 * price. How paid plans can be paid today comes from the same answer (landingPaymentsNote), so the
 * page never claims a way to pay that is not set up. The rupee figure beside it is an approximate conversion at the stated rate, clearly
 * labelled as such, because quoting a rupee price we do not charge would be a lie about the product.
 * If plans are ever genuinely priced in rupees, that is a change in the backend and in Stripe, not
 * a change to this file.
 */

/**
 * The rate the rupee approximations are shown at. A fixed, stated number rather than a live rate:
 * the page tells the visitor what rate it used, so the figure can be checked instead of trusted.
 * Update it when it drifts; nothing breaks if it is stale, the label just needs to stay true.
 */
const PKR_PER_USD = 280

const approxPkr = (priceCents: number) => {
  const rupees = (priceCents / 100) * PKR_PER_USD
  return `about Rs ${(Math.round(rupees / 50) * 50).toLocaleString('en-US')}`
}

/** What each plan gives, in words, built from the plan's own numbers. */
function planPoints(plan: PlanInfo): string[] {
  return [
    `${plan.maxProducts.toLocaleString()} products`,
    `${plan.aiGenerationsPerMonth} AI generations a month`,
    `${plan.aiChatMessagesPerMonth.toLocaleString()} shop assistant messages a month`,
    `${plan.marketingEmailsPerMonth.toLocaleString()} emails to customers a month`,
    `${plan.maxStaff} staff accounts besides you`,
    plan.analyticsMaxDays >= 366 ? 'A full year of reports' : `${plan.analyticsMaxDays} days of reports`,
    plan.customDomain ? 'Your own domain name' : 'Your shop on a ZYRO link',
  ]
}

function PricingCard({ plan, featured, href }: { plan: PlanInfo; featured: boolean; href: string | null }) {
  const free = plan.priceCents === 0
  return (
    <div
      className={`flex h-full flex-col gap-5 rounded-3xl p-6 sm:p-8 ${featured ? 'brand-block' : 'border border-border bg-surface'}`}
    >
      <div>
        <div className="flex items-center gap-2">
          <h3 className="text-xl font-bold">{plan.name}</h3>
        </div>

        <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
          <span className="font-serif text-figure">${plan.priceCents / 100}</span>
          {!free && <span className="text-sm text-text-muted">per month</span>}
        </p>
        {!free && (
          <p className="mt-1 text-sm text-text-muted">
            {approxPkr(plan.priceCents)} a month, at Rs {PKR_PER_USD} to the dollar
          </p>
        )}
        {free && <p className="mt-1 text-sm text-text-muted">No card needed. No time limit.</p>}
      </div>

      <ul role="list" className="flex flex-1 flex-col gap-2.5">
        {planPoints(plan).map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-sm">
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="mt-0.5 shrink-0">
              <path
                d="M4 10.4l3.4 3.4L16 5.6"
                className="stroke-accent-ink"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-text-secondary">{point}</span>
          </li>
        ))}
      </ul>

      {href && (
        <Link to={href} className={buttonStyles({ variant: featured ? 'accent' : 'secondary', size: 'lg', className: 'w-full' })}>
          {free ? (href === '/register' ? 'Start free' : 'Open your plans') : `Choose ${plan.name}`}
        </Link>
      )}
    </div>
  )
}

export function PricingSection() {
  const [plans, setPlans] = useState<PlanInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [payments, setPayments] = useState<PaymentsAvailable | null>(null)
  const { isLoading, isAuthenticated, user, stores } = useAuth()
  // A signed-in owner already has a store: their plan buttons go to their own plans, not to sign-up.
  const signedInOwner = stores.some((s) => s.role === 'owner')
  const href = landingPlanLink(signedInOwner, !isLoading && canStartStore(isAuthenticated ? user : null, stores))

  useEffect(() => {
    plansApi
      .catalog()
      .then((c) => {
        setPlans(c.plans)
        setPayments({ card: c.billingConfigured, transfer: c.transferConfigured })
      })
      .catch(() => setFailed(true))
  }, [])

  return (
    <section id="pricing" className="scroll-mt-16 py-20 lg:py-32">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="rise font-serif text-h1 font-normal tracking-tight">
            Start free. <em className="italic text-accent-ink">Pay when you grow.</em>
          </h2>
          <p className="mt-4 max-w-2xl text-base text-text-secondary">
            Every plan has every feature. Paid plans raise the limits.
            {payments && ` ${landingPaymentsNote(payments)}`}
          </p>

        {plans === null ? (
          <p className="mt-10 text-sm text-text-muted">{failed ? 'The prices could not load. Reload the page to try again.' : 'Loading the prices'}</p>
        ) : (
          <ul role="list" className="mt-10 grid gap-5 lg:grid-cols-3">
            {plans.map((plan) => (
              <li key={plan.tier} className="rise">
                  <PricingCard plan={plan} featured={plan.priceCents === 0} href={href} />
              </li>
            ))}
          </ul>
        )}

      </div>
    </section>
  )
}
