import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { Wordmark } from '../../components/ui/Wordmark'
import { useAuth } from '../../context/AuthContext'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { planPaymentsApi, priceLabel, type OwnerPlanRequest } from '../../lib/planPaymentsApi'
import type { MyStore } from '../../types/store'
import { OwnerOnly } from './OwnerOnly'

function Receipt({ shop }: { shop: MyStore }) {
  const { user } = useAuth()
  const { id } = useParams()
  const [payment, setPayment] = useState<OwnerPlanRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    planPaymentsApi.overview(shop.id).then(
      (o) => {
        if (!current) return
        const paid = o.history.find((p) => p.id === id && p.status === 'approved')
        if (paid) setPayment(paid)
        else setError('There is no receipt here.')
      },
      (e) => current && setError(errorMessage(e, 'Could not load the receipt.'))
    )
    return () => {
      current = false
    }
  }, [shop.id, id])

  if (error) return <Alert>{error}</Alert>
  if (!payment) return <Spinner label="Loading the receipt" />
  const rows = [
    ['Receipt', payment.referenceCode],
    ['Paid', payment.decidedAt && formatDate(payment.decidedAt)],
    ['Shop', shop.name],
    ['Paid by', user?.name ? `${user.name}, ${user.email}` : user?.email],
    ['For', `Pro plan${payment.periodEnd ? `, to ${formatDate(payment.periodEnd)}` : ''}`],
  ]
  return (
    <>
      <Button className="self-start print:hidden" onClick={() => window.print()}>Print</Button>
      <article aria-label={`Receipt ${payment.referenceCode}`} className="paper flex max-w-xl flex-col gap-8 rounded-2xl border border-border p-8 print:rounded-none print:border-0 print:p-0">
        <Wordmark className="text-2xl" />
        <dl className="flex flex-col">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 border-b border-border py-3">
              <dt>{label}</dt>
              <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-6 py-4 text-xl font-bold">
            <dt>Total paid</dt>
            <dd className="tabular-nums">{priceLabel(payment.amountMinor, payment.currency, formatMoney)}</dd>
          </div>
        </dl>
      </article>
    </>
  )
}

/** The receipt for one plan payment by transfer, to print or save as a PDF. Card payments have theirs at Stripe. */
export function PlanReceiptPage() {
  return <OwnerOnly title="Receipt">{(shop) => <Receipt shop={shop} />}</OwnerOnly>
}
