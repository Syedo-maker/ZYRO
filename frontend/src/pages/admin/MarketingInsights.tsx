import { useEffect, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { cartRecoveryApi } from '../../lib/shopApi'
import type { CartRecoveryPerformance } from '../../types/shop'

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="mb-4 font-display text-base font-bold">{title}</h2>
      {children}
    </section>
  )
}

/** One step of the recovery funnel: a count, and its share of emails sent. */
function Step({ label, value, sent }: { label: string; value: number; sent: number }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-semibold text-text-secondary">{label}</dt>
      <dd className="font-serif text-5xl leading-none tracking-tight">
        {value}
        {sent > 0 && label !== 'Sent' && <span className="ml-1.5 text-sm font-semibold text-text-secondary">({Math.round((value / sent) * 100)}%)</span>}
      </dd>
    </div>
  )
}

/**
 * How the abandoned-cart reminders are doing. Sales by category live in Reports. It needs the analytics
 * permission; for anyone without it (or if the request fails) the card is simply left out.
 */
export function MarketingInsights({ storeId }: { storeId: string }) {
  const [recovery, setRecovery] = useState<CartRecoveryPerformance | null>(null)

  useEffect(() => {
    let cancelled = false
    cartRecoveryApi
      .performance(storeId)
      .then((r) => !cancelled && setRecovery(r))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [storeId])

  if (!recovery) return null
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {recovery && (
        <Card title="Abandoned-cart recovery">
          {!recovery.emailConfigured && (
            <div className="mb-4">
              <Alert tone="info">
                Email sending is not set up, so abandoned-cart reminders are not being sent. Nothing is used from your AI allowance until it
                is.
              </Alert>
            </div>
          )}
          {recovery.sent === 0 ? (
            <p className="text-sm text-text-secondary">No recovery emails sent yet. When a logged-in shopper leaves items in their cart, a reminder is sent automatically.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Step label="Sent" value={recovery.sent} sent={recovery.sent} />
              <Step label="Ordered" value={recovery.converted} sent={recovery.sent} />
            </dl>
          )}
        </Card>
      )}
    </div>
  )
}
