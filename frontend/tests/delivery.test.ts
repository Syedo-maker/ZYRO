import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deliveryDays, deliveryProblems, deliverySummary, phoneProblem } from '../src/lib/delivery.ts'

const area = (rateAmount: number, more: object = {}) => ({ id: 'a', name: 'A', region: '', cities: [], rateAmount, freeAbove: null, minDays: null, maxDays: null, ...more })
const money = (n: number) => `Rs ${n}`

test('delivery days are said the way people say them', () => {
  const say = (minDays: number | null, maxDays: number | null) => deliveryDays({ minDays, maxDays })
  assert.deepEqual([say(null, null), say(0, 0), say(1, 1), say(2, 4), say(null, 3), say(0, 1)], [null, 'Same day', '1 day', '2 to 4 days', '3 days', 'Same day to 1 day'])
})

test('the summary promises only what holds for every area', () => {
  assert.equal(deliverySummary([], money), 'Free delivery.')
  assert.equal(deliverySummary([area(0)], money), 'Free delivery.')
  assert.equal(deliverySummary([area(200, { minDays: 2, maxDays: 4, freeAbove: 3000 })], money), 'Delivery Rs 200, 2 to 4 days. Free from Rs 3000.')
  assert.equal(deliverySummary([area(150, { minDays: 1, maxDays: 1, freeAbove: 3000 }), area(300)], money), 'Delivery from Rs 150.')
  assert.equal(deliverySummary([area(150, { minDays: 1, maxDays: 1 }), area(300, { minDays: 3, maxDays: 5 })], money), 'Delivery from Rs 150, 1 to 5 days.')
})

test('a Pakistani number needs all its digits, however it is written', () => {
  for (const ok of ['03001234567', '0300 1234567', '+92 300 1234567', '0092-300-1234567', '923001234567', '042 35761234']) assert.equal(phoneProblem(ok, 'PK'), null, ok)
  for (const bad of ['', '0300123456', '03001234567890', '12345', 'call me']) assert.notEqual(phoneProblem(bad, 'PK'), null, bad)
  assert.equal(phoneProblem('+44 20 7946 0958', 'PK'), null)
  assert.equal(phoneProblem('212 555 0100', 'US'), null)
})

test('checkout names each field that is missing', () => {
  const empty = { name: '', phone: '', email: 'x', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'PK' }
  assert.deepEqual(Object.keys(deliveryProblems(empty)).sort(), ['city', 'email', 'line1', 'name', 'phone'])
  assert.deepEqual(deliveryProblems({ ...empty, name: 'A', phone: '03001234567', email: '', line1: '1', city: 'Lahore' }), {})
})
