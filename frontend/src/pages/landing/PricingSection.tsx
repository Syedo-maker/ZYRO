import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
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

const reports = (plan: PlanInfo) => (plan.analyticsMaxDays >= 366 ? 'A year' : `${plan.analyticsMaxDays} days`)

/** What people choose a plan by. Every limit is in the table under the cards. */
function planPoints(plan: PlanInfo): string[] {
  return [
    `${plan.maxProducts.toLocaleString()} products`,
    `${plan.maxStaff} staff accounts`,
    `${reports(plan)} of reports`,
    ...(plan.customDomain ? ['Your own domain'] : []),
  ]
}

const LIMITS: { label: string; of: (plan: PlanInfo) => string }[] = [
  { label: 'Products', of: (p) => p.maxProducts.toLocaleString() },
  { label: 'Staff accounts, besides you', of: (p) => p.maxStaff.toLocaleString() },
  { label: 'Reports', of: reports },
  { label: 'AI writing, a month', of: (p) => p.aiGenerationsPerMonth.toLocaleString() },
  { label: 'Shop assistant answers, a month', of: (p) => p.aiChatMessagesPerMonth.toLocaleString() },
  { label: 'Emails to customers, a month', of: (p) => p.marketingEmailsPerMonth.toLocaleString() },
]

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
        <p className="mt-1 text-sm text-text-muted">{free ? 'No card needed' : approxPkr(plan.priceCents)}</p>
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
    <section id="pricing" className="scroll-mt-16 py-20 lg:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="rise font-serif text-h1 font-normal tracking-tight">
            Start free. <em className="italic text-accent-ink">Pay when you grow.</em>
          </h2>
          <p className="mt-4 max-w-2xl text-base text-text-secondary">Every plan runs a whole shop. Paid ones raise the limits.</p>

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
        {plans && (
          <details className="group mt-8">
            <summary className="inline-flex min-h-11 list-none items-center gap-2 font-semibold hover:underline [&::-webkit-details-marker]:hidden">
              Compare every limit
              <Plus aria-hidden="true" className="h-5 w-5 text-accent-ink group-open:rotate-45" strokeWidth={2} />
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="py-3 pr-4 font-semibold">Plan</th>
                    {plans.map((p) => <th key={p.tier} scope="col" className="py-3 pr-4 font-semibold">{p.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {LIMITS.map((row) => (
                    <tr key={row.label} className="border-b border-border">
                      <th scope="row" className="py-3 pr-4 font-normal text-text-secondary">{row.label}</th>
                      {plans.map((p) => <td key={p.tier} className="py-3 pr-4 tabular-nums">{row.of(p)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
        {payments && (
          <p className="mt-4 text-sm text-text-muted">
            {landingPaymentsNote(payments)} Rupee prices are at Rs {PKR_PER_USD} to the dollar.
          </p>
        )}
      </div>
    </section>
  )
}
