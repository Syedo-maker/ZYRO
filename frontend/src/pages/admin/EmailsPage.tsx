import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/page/PageHeader'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { buttonStyles } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { campaignsApi, groupName, type Campaign } from '../../lib/campaignsApi'
import { formatDate, formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { NeedsPermission } from './NeedsPermission'

/** Emails the shop wrote to its customers, and what each one brought in. */
function EmailsContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const [list, setList] = useState<{ currency: string; data: Campaign[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (storeId) setList(await campaignsApi.list(storeId))
  }, [storeId])
  useEffect(() => {
    load().catch((e) => setError(errorMessage(e)))
  }, [load])

  const write = <Link to="/admin/marketing/emails/new" className={buttonStyles()}>Write email</Link>
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <PageHeader title="Emails">{list && list.data.length > 0 && write}</PageHeader>
      {error && <Alert>{error}</Alert>}
      {!list && !error && <Spinner label="Loading emails" />}

      {list?.data.length === 0 && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface px-6 py-14 text-center">
          <div>
            <h2 className="font-display text-base font-bold">Bring customers back</h2>
            <p className="mt-1 text-sm text-text-secondary">Tell them about a sale or something new.</p>
          </div>
          {write}
        </div>
      )}

      {list && list.data.length > 0 && (
        <ul role="list" aria-label="Emails" className="overflow-hidden rounded-2xl border border-border bg-surface text-sm">
          {list.data.map((c) => (
            <li key={c.id} className="border-t border-border first:border-0">
              <Link to={`/admin/marketing/emails/${c.id}`} className="flex min-h-16 items-center gap-4 px-5 py-3 -outline-offset-2 hover:bg-subtle">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.subject}</span>
                  <span className="block truncate text-text-secondary">{groupName(c.audience)}{c.sentAt && `, ${formatDate(c.sentAt)}`}</span>
                </span>
                {c.status === 'sent' && c.results ? (
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block font-semibold">{formatMoney(c.results.sales, list.currency)}</span>
                    <span className="block text-text-secondary">{c.results.orders} {c.results.orders === 1 ? 'order' : 'orders'} from {c.results.sent} sent</span>
                  </span>
                ) : (
                  <Badge tone={c.status === 'sending' ? 'warning' : 'neutral'}>{c.status === 'sending' ? 'Sending' : 'Draft'}</Badge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function EmailsPage() {
  return (
    <NeedsPermission permission="discounts_write" title="Emails" what="Emails need the Discounts permission">
      <EmailsContent />
    </NeedsPermission>
  )
}
