import { Link } from 'react-router-dom'
import { formatDate, formatMoney } from '../../lib/format'
import { priceLabel, type OwnerPlanRequest } from '../../lib/planPaymentsApi'
import { Badge } from '../ui/Badge'
import { rowActionStyles } from '../ui/Button'

const STATUS: Record<OwnerPlanRequest['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  awaiting_proof: { label: 'Waiting for your payment', tone: 'neutral' },
  pending: { label: 'Being reviewed', tone: 'warning' },
  approved: { label: 'Paid', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  revoked: { label: 'Ended', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

/** What the owner paid by transfer, newest first, with a receipt for each payment that arrived. */
export function PlanPaymentList({ payments }: { payments: OwnerPlanRequest[] }) {
  return (
    <ul role="list" className="-mb-2 divide-y divide-border text-sm">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
          <span className="font-semibold tabular-nums">{priceLabel(p.amountMinor, p.currency, formatMoney)}</span>
          <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
          <span className="flex-1 text-text-secondary">{p.submittedAt && formatDate(p.submittedAt)}</span>
          {p.status === 'approved' && <Link to={`/admin/billing/receipts/${p.id}`} className={rowActionStyles()}>Receipt</Link>}
          {p.reason && <span className="w-full text-text-secondary">Reason: {p.reason}</span>}
        </li>
      ))}
    </ul>
  )
}
