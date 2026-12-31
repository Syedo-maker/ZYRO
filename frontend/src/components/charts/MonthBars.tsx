const HEIGHT = 160

const name = (month: string, long: boolean) => new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' })

/** One count per month. Few enough bars that each says its own number, so there is no axis and nothing to hover. */
export function MonthBars({ label, months }: { label: string; months: { month: string; value: number }[] }) {
  const top = Math.max(1, ...months.map((m) => m.value))
  return (
    <ol aria-label={label} className="flex items-end gap-1 sm:gap-2">
      {months.map((m) => (
        <li key={m.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-xs text-text-secondary">
          <span className="sr-only">{name(m.month, true)}: {m.value.toLocaleString()}</span>
          <span aria-hidden="true" className="font-semibold tabular-nums text-text">{m.value.toLocaleString()}</span>
          <span aria-hidden="true" className="w-full max-w-10 rounded-t-[4px] border-b border-border bg-series-online" style={{ height: Math.max(m.value ? 3 : 1, Math.round((m.value / top) * HEIGHT)) }} />
          <span aria-hidden="true" className="max-w-full truncate">{name(m.month, false)}</span>
        </li>
      ))}
    </ol>
  )
}
