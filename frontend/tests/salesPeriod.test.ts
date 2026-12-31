import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayOf, periodFrom } from '../src/lib/salesPeriod.ts'

const now = new Date(2026, 11, 31, 15, 30)
const read = (q: string) => {
  const p = periodFrom(new URLSearchParams(q), now)
  return { days: p.days, from: p.from, to: p.to, current: p.current.map(dayOf), previous: p.previous.map(dayOf) }
}

test('30 days up to and including today, unless the address says otherwise', () => {
  const usual = { days: 30, from: '2026-12-02', to: '2026-12-31', current: ['2026-12-02', '2027-01-01'], previous: ['2026-11-02', '2026-12-02'] }
  assert.deepEqual(read(''), usual)
  assert.equal(read('days=7').from, '2026-12-25')
  for (const wrong of ['days=5', 'from=2026-12-01', 'from=2026-12-05&to=2026-12-01', 'from=2026-02-30&to=2026-03-02', 'from=x&to=y']) assert.deepEqual(read(wrong), usual, wrong)
})

test('chosen dates include both days and compare with as many days before', () => {
  assert.deepEqual(read('from=2026-11-01&to=2026-11-30'), { days: null, from: '2026-11-01', to: '2026-11-30', current: ['2026-11-01', '2026-12-01'], previous: ['2026-10-02', '2026-11-01'] })
  assert.deepEqual(read('from=2026-03-29&to=2026-03-29').previous, ['2026-03-28', '2026-03-29'])
})
