import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FIELD } from '../ui/Input'
import { dayOf, periodFrom, PERIODS } from '../../lib/salesPeriod'

/** The period of a report, kept in the address so it can be shared and survives a reload. */
export function useReportPeriod() {
  const [params, setParams] = useSearchParams()
  const query = params.toString()
  const period = useMemo(() => periodFrom(new URLSearchParams(query)), [query])
  const pick = useCallback((next: { days: number } | { from: string; to: string }) => {
    setParams('days' in next ? (next.days === 30 ? {} : { days: String(next.days) }) : next, { replace: true })
  }, [setParams])
  return { period, pick }
}

const TAB = 'h-9 rounded-full px-4 text-sm font-medium'
const DATE = `h-9 border-border-input ${FIELD}`

export function PeriodPicker({ period, pick }: ReturnType<typeof useReportPeriod>) {
  const chosen = period.days === null
  const today = dayOf(new Date())
  const tab = (on: boolean) => `${TAB} ${on ? 'bg-text text-bg' : 'text-text-secondary hover:text-text'}`
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chosen && (
        <div className="flex items-center gap-2 text-sm">
          <input type="date" aria-label="From" className={DATE} value={period.from} max={period.to} onChange={(e) => e.target.value && pick({ from: e.target.value, to: period.to })} />
          <span className="text-text-secondary">to</span>
          <input type="date" aria-label="To" className={DATE} value={period.to} min={period.from} max={today} onChange={(e) => e.target.value && pick({ from: period.from, to: e.target.value })} />
        </div>
      )}
      <div role="group" aria-label="Period" className="flex rounded-full border border-border-input bg-surface p-1">
        {PERIODS.map((d) => (
          <button key={d} type="button" onClick={() => pick({ days: d })} aria-pressed={period.days === d} className={tab(period.days === d)}>
            {d} days
          </button>
        ))}
        <button type="button" aria-pressed={chosen} onClick={() => !chosen && pick({ from: period.from, to: period.to })} className={tab(chosen)}>
          Dates
        </button>
      </div>
    </div>
  )
}
