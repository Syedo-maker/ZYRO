import { useState } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { FIELD } from '../../../components/ui/Input'
import { returnsApi } from '../../../lib/customersApi'
import { formatDate } from '../../../lib/format'
import { itemsText } from '../../../lib/orderHistory'
import { errorMessage } from '../../../lib/ordersApi'
import type { ReturnRequest, ReturnStatus } from '../../../types/commerce'

const STATUS: Record<ReturnStatus, { label: string; tone: 'warning' | 'neutral' }> = {
  requested: { label: 'Waiting for your answer', tone: 'warning' },
  approved: { label: 'Waiting for the items', tone: 'neutral' },
  declined: { label: 'Declined', tone: 'neutral' },
  closed: { label: 'Refunded', tone: 'neutral' },
}

/** What a customer asked to send back, and the shop's answer. Used on the order and on Returns. */
export function ReturnRequestCard({ request, storeId, heading, onDecided, refund }: { request: ReturnRequest; storeId: string; heading?: React.ReactNode; onDecided: () => void; refund?: React.ReactNode }) {
  const [asking, setAsking] = useState<'approve' | 'decline' | null>(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = STATUS[request.status]
  const open = request.status === 'requested' || request.status === 'approved'

  async function decide() {
    if (!asking) return
    setBusy(true)
    setError(null)
    try {
      await returnsApi.decide(storeId, request.id, asking, reply.trim() || undefined)
      setAsking(null)
      setReply('')
      onDecided()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {heading}
          <Badge tone={status.tone}>{status.label}</Badge>
          <span className="text-text-secondary">{formatDate(request.createdAt)}</span>
        </div>
        <span className="break-words">{itemsText(request.items)}</span>
        <span className="break-words text-text-secondary">Reason: {request.reason}</span>
        {request.reply && <span className="break-words text-text-secondary">Your reply: {request.reply}</span>}
      </div>
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAsking('decline')}>Decline return</Button>
          {request.status === 'requested' ? <Button size="sm" onClick={() => setAsking('approve')}>Approve return</Button> : refund}
        </div>
      )}
      {asking && (
        <Dialog open onClose={() => setAsking(null)} title={asking === 'approve' ? 'Approve this return?' : 'Decline this return?'}>
          <div className="flex flex-col gap-4">
            {asking === 'approve' && <p className="text-sm text-text-secondary">Refund the items when they arrive.</p>}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="return-reply" className="text-sm font-medium">{asking === 'approve' ? 'How should they send it back? (optional)' : 'Reason for the customer (optional)'}</label>
              <textarea id="return-reply" rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} className={`border-border-input py-2.5 ${FIELD}`} />
            </div>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAsking(null)} disabled={busy}>Close</Button>
              <Button variant={asking === 'approve' ? 'primary' : 'danger'} onClick={() => void decide()} loading={busy}>{asking === 'approve' ? 'Approve return' : 'Decline return'}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
