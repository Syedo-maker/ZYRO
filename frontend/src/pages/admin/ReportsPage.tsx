import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ExportButton } from '../../components/page/ExportButton'
import { PageHeader, Panel } from '../../components/page/PageHeader'
import { PeriodPicker, useReportPeriod } from '../../components/page/PeriodPicker'
import { LoadError } from '../../components/ui/RequestStates'
import { Spinner } from '../../components/ui/Spinner'
import { SalesByDayChart } from '../../components/charts/SalesByDayChart'
import { CategorySales, ChannelSplit, StatTile, TopProducts } from '../../components/charts/DashboardParts'
import { UpgradeNotice } from '../../components/billing/UpgradeNotice'
import { upgradeHintOf } from '../../lib/billingApi'
import { formatMoney } from '../../lib/format'
import { errorMessage } from '../../lib/ordersApi'
import { analyticsApi } from '../../lib/shopApi'
import type { AnalyticsSummary } from '../../types/shop'
import { NeedsPermission } from './NeedsPermission'

/** Sales in depth for a chosen period, against the period before it. The period is in the address. */
function ReportsContent() {
  const { activeStore } = useAuth()
  const storeId = activeStore?.id
  const { period, pick } = useReportPeriod()
  const [data, setData] = useState<{ now: AnalyticsSummary; before: AnalyticsSummary } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [limitError, setLimitError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let current = true
    setData(null)
    setError(null)
    const tz = -new Date().getTimezoneOffset()
    const [now, before] = [period.current, period.previous]
    Promise.all([analyticsApi.summary(storeId, now[0], now[1], tz), analyticsApi.summary(storeId, before[0], before[1], tz)])
      .then(([now, before]) => current && setData({ now, before }))
      .catch((e) => {
        if (!current) return
        if (upgradeHintOf(e) && period.days !== 30) {
          // The plan does not cover a report this long: say so and go back to the 30 days every plan includes.
          setLimitError(e)
          pick({ days: 30 })
        } else {
          setError(errorMessage(e, 'Could not load your reports.'))
        }
      })
    return () => {
      current = false
    }
  }, [storeId, period, attempt, pick])

  if (!activeStore) return <p className="text-text-secondary">No shop found for this account yet.</p>
  const currency = data?.now.currency ?? 'USD'
  const money = (n: number) => formatMoney(n, currency)
  const t = data?.now.totals
  const p = data?.before.totals

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reports">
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
      {!data && !error && <div className="flex justify-center py-16"><Spinner label="Loading your reports" /></div>}

      {data && t && p && (
        <>
          <section aria-label="Key figures" className="grid gap-5 lg:grid-cols-5">
            <div className="brand-block rounded-2xl p-6 lg:col-span-2">
              <StatTile big label="Net sales" value={money(t.netSales)} current={t.netSales} previous={p.netSales} />
            </div>
            <div className="grid grid-cols-2 content-center gap-x-6 gap-y-5 rounded-2xl border border-border bg-surface p-6 sm:grid-cols-3 lg:col-span-3">
            <StatTile label="Orders" value={String(t.orders)} current={t.orders} previous={p.orders} />
            <StatTile label="Average order" value={money(t.averageOrderValue)} current={t.averageOrderValue} previous={p.averageOrderValue} />
            <StatTile label="Refunds" value={money(t.refunds.total)} current={t.refunds.total} previous={p.refunds.total} invert />
            </div>
          </section>

          {t.orders === 0 && t.refunds.count === 0 ? (
            <p className="rounded-2xl border border-border bg-surface px-6 py-12 text-center text-text-secondary">No sales in this period.</p>
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-3">
              <Panel title="Sales per day" className="lg:col-span-2" action={<ExportButton path={analyticsApi.exportPath(activeStore.id, 'days', period.current)} name="zyro-sales" what="sales per day" />}>
                <SalesByDayChart daily={data.now.daily} currency={currency} />
              </Panel>
              <Panel title="Where sales come from">
                <ChannelSplit data={data.now.byChannel} currency={currency} />
              </Panel>
              <Panel title="Top products" className="lg:col-span-2" action={<ExportButton path={analyticsApi.exportPath(activeStore.id, 'products', period.current)} name="zyro-products-sold" what="every product sold" />}>
                {data.now.topProducts.length === 0 ? <p className="text-text-secondary">No items sold.</p> : <TopProducts products={data.now.topProducts} currency={currency} />}
              </Panel>
              <Panel title="Other figures">
                <dl className="flex flex-col gap-3 text-sm">
                  {[
                    ['Sold before refunds', money(t.grossSales)],
                    ['Items sold', String(t.unitsSold)],
                    ['New customers', String(t.newCustomers)],
                    ['Discounts given', money(t.discountsGiven)],
                    ['Tax collected', money(t.taxCollected)],
                    ...(t.costCoveragePercent > 0 ? [['Profit on products', money(t.productMargin)]] : []),
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4">
                      <dt className="text-text-secondary">{label}</dt>
                      <dd className="font-medium tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                {t.costCoveragePercent > 0 && t.costCoveragePercent < 100 && (
                  <p className="mt-3 text-sm text-text-secondary">Profit covers the {t.costCoveragePercent}% of items that have a cost.</p>
                )}
              </Panel>
              {data.now.byCategory.length > 0 && (
                <Panel title="Sales by category" className="lg:col-span-2">
                  <CategorySales categories={data.now.byCategory} currency={currency} />
                </Panel>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Only for someone with analytics_read; anyone else sees just the page's title and what is missing. */
export function ReportsPage() {
  return (
    <NeedsPermission permission="analytics_read" title="Reports" what="Reports need the Analytics permission">
      <ReportsContent />
    </NeedsPermission>
  )
}
