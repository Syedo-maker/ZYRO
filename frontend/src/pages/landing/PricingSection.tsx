import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonStyles } from '../../components/ui/Button'
import { Reveal } from './Reveal'
import { plansApi } from '../../lib/billingApi'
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
  return `about Rs ${Math.round(rupees / 50) * 50}`
}

/** What each plan gives, in words, built from the plan's own numbers. */
function planPoints(plan: PlanInfo): string[] {
  return [
    `${plan.maxProducts.toLocaleString()} products`,
    `${plan.aiGenerationsPerMonth} AI generations a month`,
    `${plan.aiChatMessagesPerMonth.toLocaleString()} shop assistant messages a month`,
    `${plan.maxStaff} staff accounts besides you`,
    plan.analyticsMaxDays >= 366 ? 'A full year of reports' : `${plan.analyticsMaxDays} days of reports`,
    plan.customDomain ? 'Your own domain (coming soon)' : 'Your shop on a ZYRO link',
  ]
}

function PricingCard({ plan, featured, href }: { plan: PlanInfo; featured: boolean; href: string }) {
  const free = plan.priceCents === 0
  return (
    <div
      className={`flex h-full flex-col gap-5 rounded-2xl border p-6 ${
        featured ? 'border-accent-ink/70 bg-surface-2 text-text shadow-glow' : 'border-border bg-surface text-text'
      }`}
    >
      <div>
        <div className="flex items-center gap-2">
          <h3 className="font-display text-xl font-extrabold">{plan.name}</h3>
          {featured && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-on-accent">Most popular</span>}
        </div>

        <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-4xl font-extrabold">{free ? 'Free' : `$${plan.priceCents / 100}`}</span>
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

      <Link
        to={href}
        className={buttonStyles({ variant: featured ? 'accent' : 'secondary', className: 'w-full' })}
      >
        {free ? (href === '/register' ? 'Start free' : 'Open your plans') : `Choose ${plan.name}`}
      </Link>
    </div>
  )
}

export function PricingSection() {
  const [plans, setPlans] = useState<PlanInfo[] | null>(null)
  const [payments, setPayments] = useState<PaymentsAvailable | null>(null)
  const { stores } = useAuth()
  // A signed-in owner already has a store: their plan buttons go to their own plans, not to sign-up.
  const signedInOwner = stores.some((s) => s.role === 'owner')

  useEffect(() => {
    plansApi
      .catalog()
      .then((c) => {
        setPlans(c.plans)
        setPayments({ card: c.billingConfigured, transfer: c.transferConfigured })
      })
      .catch(() => setPlans(null))
  }, [])

  return (
    <section id="pricing" className="bg-bg py-16 lg:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <h2 className="max-w-2xl font-serif text-h1 font-normal tracking-tight text-text">
            Start free. Pay only when it is <em className="italic text-accent-ink">worth it</em>.
          </h2>
          <p className="mt-4 max-w-2xl text-base text-text-secondary">
            Every plan includes the AI, the counter sales and everything in the list above. Paid plans raise the limits.
            {payments && ` ${landingPaymentsNote(payments)}`}
          </p>
        </Reveal>

        {plans === null ? (
          <p className="mt-10 text-sm text-text-muted">
            Plan prices are loading. If they do not appear,{' '}
            <Link to={landingPlanLink(signedInOwner)} className="font-semibold underline">
              {signedInOwner ? 'open your plans' : 'start free'}
            </Link>{' '}
            and see them in your dashboard.
          </p>
        ) : (
          <ul role="list" className="mt-10 grid gap-5 lg:grid-cols-3">
            {plans.map((plan, i) => (
              <li key={plan.tier}>
                <Reveal delayMs={i * 90} className="h-full">
                  <PricingCard plan={plan} featured={plan.tier === 'PRO'} href={landingPlanLink(signedInOwner)} />
                </Reveal>
              </li>
            ))}
          </ul>
        )}

        <Reveal delayMs={140}>
          <p className="mt-6 text-sm text-text-muted">
            Run out of AI for the month? Carry on without it, wait for the reset, or buy a one-off pack. Nothing stops working and nothing
            is charged automatically.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
