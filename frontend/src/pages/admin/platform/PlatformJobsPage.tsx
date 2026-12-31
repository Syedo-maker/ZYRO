import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from '../../../components/page/PageHeader'
import { Badge } from '../../../components/ui/Badge'
import { rowActionStyles } from '../../../components/ui/Button'
import { LoadError } from '../../../components/ui/RequestStates'
import { Spinner } from '../../../components/ui/Spinner'
import { useToast } from '../../../components/ui/useToast'
import { formatDateTime } from '../../../lib/format'
import { errorMessage } from '../../../lib/ordersApi'
import { platformApi, type JobQueue } from '../../../lib/platformApi'
import { PlatformOnly } from './PlatformOnly'

const NAMES: Record<string, string> = {
  'order-emails': 'Order emails',
  'campaign-emails': 'Emails to customers',
  'cart-recovery': 'Cart reminders',
  'plan-payments': 'Plan reminders and endings',
  ai: 'AI answers',
  advisor: 'Growth tips',
  trends: 'Market trends',
  'product-scout': 'Product Scout',
  upkeep: 'Clean-up and domains',
}

function Jobs() {
  const toast = useToast()
  const [queues, setQueues] = useState<JobQueue[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      platformApi.jobs().then(
        (r) => {
          setQueues(r.data)
          setError(null)
        },
        (e) => setError(errorMessage(e, 'Could not load the background jobs.'))
      ),
    []
  )
  useEffect(() => {
    void load()
  }, [load])

  async function act(work: () => Promise<{ count: number }>, done: string) {
    setBusy(true)
    try {
      await work()
      await load()
      toast.success(done)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (error) return <LoadError message={error} onRetry={() => void load()} />
  if (!queues) return <Spinner label="Loading the background jobs" />
  return (
    <ul aria-label="Background jobs" className="divide-y divide-border rounded-2xl border border-border bg-surface">
      {[...queues].sort((a, b) => Number(b.failed > 0) - Number(a.failed > 0)).map((q) => (
        <li key={q.name} className="flex flex-col gap-2 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <span className="flex items-center gap-3 font-semibold">
              {NAMES[q.name] ?? q.name}
              {q.failed > 0 && <Badge tone="danger">{q.failed} failed</Badge>}
            </span>
            <span className="flex items-center gap-4 text-sm text-text-secondary">
              {q.waiting > 0 ? `${q.waiting} waiting` : q.failed === 0 && 'Fine'}
              {q.failed > 0 && q.mayRetry && (
                <button type="button" disabled={busy} className={rowActionStyles()} onClick={() => void act(() => platformApi.retryJobs(q.name), 'Trying again')}>Try again</button>
              )}
              {q.failed > 0 && (
                <button type="button" disabled={busy} className={rowActionStyles()} onClick={() => void act(() => platformApi.clearJobs(q.name), 'Cleared')}>Clear</button>
              )}
            </span>
          </div>
          {q.failures.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm text-text-secondary">
              {q.failures.map((f) => (
                <li key={f.id} className="flex flex-col gap-x-6 sm:flex-row sm:justify-between">
                  <span className="min-w-0 break-words">{f.why}</span>
                  <time dateTime={f.at} className="shrink-0">{formatDateTime(f.at)}</time>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

/** The work ZYRO does by itself, and what went wrong with it. */
export function PlatformJobsPage() {
  return (
    <PlatformOnly>
      <div className="flex max-w-4xl flex-col gap-5">
        <PageHeader title="Background jobs" />
        <Jobs />
      </div>
    </PlatformOnly>
  )
}
