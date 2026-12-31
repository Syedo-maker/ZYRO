export const PERIODS = [7, 30, 90] as const
export type Period = (typeof PERIODS)[number]

/** The last `days` whole local days up to and including today, and the same length just before, as instants. */
export function salesWindows(days: number, now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 - days)
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 - 2 * days)
  return { current: [start, end] as const, previous: [before, start] as const }
}
