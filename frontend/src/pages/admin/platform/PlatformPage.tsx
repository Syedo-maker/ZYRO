import { useEffect, useState } from 'react'
import { LifeBuoy, MessageSquare, Receipt, RotateCcw } from 'lucide-react'
import { MonthBars } from '../../../components/charts/MonthBars'
import { PageHeader, Panel } from '../../../components/page/PageHeader'
import { TaskList, type Task } from '../../../components/page/TaskList'
import { LoadError } from '../../../components/ui/RequestStates'
import { Spinner } from '../../../components/ui/Spinner'
import { formatMoney } from '../../../lib/format'
import { errorMessage } from '../../../lib/ordersApi'
import { platformApi, type PlatformSummary } from '../../../lib/platformApi'
import { PlatformOnly } from './PlatformOnly'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const usd = (n: number) => formatMoney(n, 'USD')

function tasksOf({ planPayments, feedback, failedJobs, shopsToHelp }: PlatformSummary['waiting']): Task[] {
  return [
    planPayments > 0 && { text: `Check ${count(planPayments, 'plan payment', 'plan payments')}`, to: '/admin/platform/plan-requests', icon: Receipt },
    shopsToHelp > 0 && { text: `Help ${count(shopsToHelp, 'shop', 'shops')}`, to: '/admin/platform/shops?show=help', icon: LifeBuoy },
    feedback > 0 && { text: `Read ${count(feedback, 'new message', 'new messages')}`, to: '/admin/platform/feedback?status=new', icon: MessageSquare },
    failedJobs === null
      ? { text: 'Background jobs do not answer', to: '/admin/platform/jobs', icon: RotateCcw }
      : failedJobs > 0 && { text: `Look at ${count(failedJobs, 'failed job', 'failed jobs')}`, to: '/admin/platform/jobs', icon: RotateCcw },
  ].filter((t): t is Task => Boolean(t))
}

function Figure({ label, value, note, big }: { label: string; value: string; note: string; big?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-sm text-text-secondary">{label}</dt>
      <dd className={`font-serif tracking-tight ${big ? 'text-figure' : 'text-4xl leading-tight'}`}>{value}</dd>
      <dd className="text-xs text-text-secondary">{note}</dd>
    </div>
  )
}

function Overview() {
  const [data, setData] = useState<PlatformSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    platformApi
      .summary()
      .then((s) => current && (setData(s), setError(null)))
      .catch((e) => current && setError(errorMessage(e, 'Could not load the platform.')))
    return () => {
      current = false
    }
  }, [attempt])

  if (error) return <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />
  if (!data) return <Spinner label="Loading the platform" />
  const [last, now] = data.months.slice(-2)
  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <Panel title="To do" className="lg:col-start-3 lg:row-start-1">
        <TaskList tasks={tasksOf(data.waiting)} />
      </Panel>
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-2 lg:row-start-1">
        <Panel title="This month">
          <dl className="grid gap-6 sm:grid-cols-2">
            <Figure big label="Shops that sold" value={now.shopsThatSold.toLocaleString()} note={`${last.shopsThatSold.toLocaleString()} last month`} />
            <Figure big label="Plans bring in, a month" value={usd(data.monthlyRecurringRevenue)} note={`${data.storesByPlan.PRO} on Pro, ${data.storesByPlan.BUSINESS} on Business`} />
            <Figure label="New shops" value={now.newShops.toLocaleString()} note={`${last.newShops.toLocaleString()} last month, ${data.stores.toLocaleString()} in all`} />
            <Figure label="AI cost, at most" value={usd(now.aiCostUsd)} note={`${usd(last.aiCostUsd)} last month`} />
          </dl>
        </Panel>
        <Panel title="Shops that sold, by month">
          <MonthBars label="Shops that sold, by month" months={data.months.map((m) => ({ month: m.month, value: m.shopsThatSold }))} />
        </Panel>
      </div>
    </div>
  )
}

/** ZYRO at a glance: what waits for somebody, and whether it grows. */
export function PlatformPage() {
  return (
    <PlatformOnly>
      <div className="flex flex-col gap-5">
        <PageHeader title="Platform" />
        <Overview />
      </div>
    </PlatformOnly>
  )
}
