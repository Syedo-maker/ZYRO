import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { StatTile } from '../../components/charts/DashboardParts'
import { ExportButton } from '../../components/page/ExportButton'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { PeriodPicker, useReportPeriod } from '../../components/page/PeriodPicker'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { useAuth } from '../../context/AuthContext'
import { upgradeHintOf } from '../../lib/billingApi'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { can } from '../../lib/permissions'
import { analyticsApi } from '../../lib/shopApi'
import type { MoneyReport } from '../../types/shop'
import { NeedsPermission } from './NeedsPermission'

const WAYS: Record<MoneyReport['byMethod'][number]['method'], string> = {
  cash: 'Cash',
  card: 'Card machine',
  cod: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  stripe: 'Card online',
  gateway: 'Online payment',
  other: 'Other',
}
const OWED = [
  ['cashWithCourier', 'Cash with couriers'],
  ['transferToCheck', 'Transfers to check'],
  ['transferAwaited', 'Transfers not sent yet'],
  ['cashToSend', 'Cash orders to ship'],
] as const

function MoneyContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { period, pick } = useReportPeriod()
  const [data, setData] = useState<{ now: MoneyReport; before: MoneyReport } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [limitError, setLimitError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setData(null)
    setError(null)
    Promise.all([analyticsApi.money(storeId, ...period.current), analyticsApi.money(storeId, ...period.previous)])
      .then(([now, before]) => current && setData({ now, before }))
      .catch((e) => {
        if (!current) return
        if (upgradeHintOf(e) && period.days !== 30) {
          // The plan does not cover a report this long: say so and go back to the 30 days every plan includes.
          setLimitError(e)
          pick({ days: 30 })
        } else setError(errorMessage(e, 'Could not load your money.'))
      })
    return () => {
      current = false
    }
  }, [storeId, period, attempt, pick])

  if (!activeStore) return <p className="text-text-secondary">No shop found for this account yet.</p>
  const { now, before } = data ?? {}
  const money = (n: number) => formatMoney(n, now?.currency ?? 'USD')
  const maySettle = can(activeStore, 'orders_write')
  const owed = now ? OWED.filter(([key]) => now.owedNow[key].orders > 0) : []

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Money">
        <PeriodPicker
          period={period}
          pick={(next) => {
            setLimitError(null)
            pick(next)
          }}
        />
      </PageHeader>
      <UpgradeNotice error={limitError} isOwner={activeStore.role === 'owner'} />
      {error && <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {!data && !error && <div className="flex justify-center py-16"><Spinner label="Loading your money" /></div>}

      {now && before && (
        <div className="grid items-start gap-5 lg:grid-cols-5">
          <section aria-label="Received" className="brand-block rounded-2xl p-6 lg:col-span-3">
            <StatTile big label="Received, after refunds" value={money(now.kept)} current={now.kept} previous={before.kept} />
          </section>

          <Panel title="Owed to you now" className="lg:col-span-2 lg:row-span-2">
            <p className="mb-4 font-serif text-4xl leading-tight tracking-tight">{money(now.owedNow.total)}</p>
            {owed.length > 0 && (
              <ul role="list" className="-mx-5 -mb-5 border-t border-border text-sm">
                {owed.map(([key, label]) => {
                  const { orders, amount } = now.owedNow[key]
                  const row = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{label}</span>
                        <span className="text-text-secondary">{orders} {orders === 1 ? 'order' : 'orders'}</span>
                      </span>
                      <span className="tabular-nums">{money(amount)}</span>
                    </>
                  )
                  const box = 'flex min-h-14 items-center gap-3 px-5 py-2'
                  return (
                    <li key={key} className="border-b border-border last:border-0">
                      {maySettle ? (
                        <Link to={key === 'cashToSend' ? '/admin/orders?status=to_ship' : '/admin/payments'} className={`${box} -outline-offset-2 hover:bg-subtle`}>
                          {row}
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
                        </Link>
                      ) : (
                        <div className={box}>{row}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Ways to pay"
            className="lg:col-span-3"
            action={now.byMethod.length > 0 && <ExportButton path={analyticsApi.exportPath(activeStore.id, 'money', period.current)} name="zyro-money" what="every payment and refund" />}
          >
            {now.byMethod.length === 0 ? (
              <p className="text-text-secondary">No money moved in this period.</p>
            ) : (
              <div className="-mx-5 -mb-5 overflow-x-auto">
                <table className="w-full text-sm" aria-label="Money by way to pay">
                  <thead className="text-text-secondary">
                    <tr className="border-b border-border">
                      <th scope="col" className="py-2 pl-5 pr-3 text-left font-medium">Way</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">Received</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium max-sm:pr-5">Refunded</th>
                      <th scope="col" className="py-2 pl-3 pr-5 text-right font-medium max-sm:hidden">Kept</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {now.byMethod.map((m) => (
                      <tr key={m.method} className="border-b border-border">
                        <th scope="row" className="py-3 pl-5 pr-3 text-left font-medium">{WAYS[m.method]}</th>
                        <td className="px-3 py-3 text-right">{money(m.received)}</td>
                        <td className="px-3 py-3 text-right max-sm:pr-5">{money(m.refunded)}</td>
                        <td className="py-3 pl-3 pr-5 text-right font-medium max-sm:hidden">{money(m.kept)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {now.byMethod.length > 1 && (
                    <tfoot className="font-semibold tabular-nums">
                      <tr>
                        <th scope="row" className="py-3 pl-5 pr-3 text-left">Total</th>
                        <td className="px-3 py-3 text-right">{money(now.received)}</td>
                        <td className="px-3 py-3 text-right max-sm:pr-5">{money(now.refunded)}</td>
                        <td className="py-3 pl-3 pr-5 text-right max-sm:hidden">{money(now.kept)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}

/** Where the shop's money is: what came in, what went back and what is still owed. */
export function MoneyPage() {
  return (
    <NeedsPermission permission="analytics_read" title="Money" what="Money needs the Analytics permission">
      <MoneyContent />
    </NeedsPermission>
  )
}
