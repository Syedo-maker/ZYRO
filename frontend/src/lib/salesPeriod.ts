export const PERIODS = [7, 30, 90] as const
export type Period = (typeof PERIODS)[number]
type Span = readonly [Date, Date]

/** What a report covers, with the same number of days just before it to compare with. */
export interface ReportPeriod {
  /** Null for dates someone chose. */
  days: Period | null
  /** The first and last day covered, as a date field writes them. */
  from: string
  to: string
  current: Span
  previous: Span
}

const midnight = (y: number, m: number, d: number) => new Date(y, m, d)
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** `days` whole local days up to and including the day before `end`, and the same length just before, as instants. */
function windows(end: Date, days: number): { current: Span; previous: Span } {
  const back = (n: number) => midnight(end.getFullYear(), end.getMonth(), end.getDate() - n)
  return { current: [back(days), end], previous: [back(2 * days), back(days)] }
}

/** The last `days` days, today included. */
export const salesWindows = (days: number, now = new Date()) => windows(midnight(now.getFullYear(), now.getMonth(), now.getDate() + 1), days)

/** A real calendar day written YYYY-MM-DD, or null. */
function readDay(text: string | null): Date | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text ?? '')
  if (!m) return null
  const d = midnight(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return dayOf(d) === text ? d : null
}

/** The period in a page's address: `?from=&to=` or `?days=`, and 30 days for anything else. */
export function periodFrom(params: URLSearchParams, now = new Date()): ReportPeriod {
  const from = readDay(params.get('from'))
  const to = readDay(params.get('to'))
  if (from && to && from <= to) {
    // Counted in calendar days, so a day of 23 or 25 hours is still one day.
    const days = Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86_400_000) + 1
    return { days: null, from: dayOf(from), to: dayOf(to), ...windows(midnight(to.getFullYear(), to.getMonth(), to.getDate() + 1), days) }
  }
  const days = PERIODS.find((d) => String(d) === params.get('days')) ?? 30
  const w = salesWindows(days, now)
  return { days, from: dayOf(w.current[0]), to: dayOf(now), ...w }
}
