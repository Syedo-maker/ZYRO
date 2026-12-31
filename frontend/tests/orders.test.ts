import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { whatsappLink } from '../src/lib/whatsapp.ts'
import { canShip, merchantStatus, paymentLabel } from '../src/lib/orderStatus.ts'
import { orderTab } from '../src/lib/orderTabs.ts'
import { MAX_SLIPS, packingSlipsPath, slipIds } from '../src/lib/packingSlips.ts'
import { emailText, eventText } from '../src/lib/orderHistory.ts'

const digitsOf = (phone: string, country?: string) => whatsappLink(phone, 'Hi', country)?.match(/wa\.me\/(\d+)\?/)?.[1] ?? null

describe('the WhatsApp link', () => {
  for (const typed of ['0300 1234567', '+92 300 1234567', '+92 0300-1234567', '92 300 1234567', '0092 300 1234567', '300 1234567']) {
    it(`${typed} opens the same number`, () => assert.equal(digitsOf(typed, 'PK'), '923001234567'))
  }
  it('keeps another country when its code was typed, and does not guess one', () => {
    assert.equal(digitsOf('+44 7700 900123', 'GB'), '447700900123')
    assert.equal(digitsOf('07700 900123', 'GB'), null)
  })
  it('has no link for something that is no phone number', () => {
    for (const p of ['', '12', 'call me']) assert.equal(digitsOf(p), null)
    assert.equal(whatsappLink(null, 'Hi'), null)
  })
  it('a message cannot change the address', () => {
    assert.equal(new URL(whatsappLink('03001234567', 'a&text=b#c ?')!).searchParams.get('text'), 'a&text=b#c ?')
  })
})

const order = (status: string, fulfilment: string, method = 'cod', paid = 'pending', channel = 'online') =>
  ({ status, fulfilment, channel, payments: [{ method, status: paid }] }) as Parameters<typeof merchantStatus>[0]

describe('the order status the shop sees', () => {
  const cases: [ReturnType<typeof order>, string, boolean][] = [
    [order('pending', 'unshipped'), 'To ship', true],
    [order('pending', 'partial'), 'Part shipped', true],
    [order('pending', 'shipped'), 'Shipped', false],
    [order('pending', 'delivered'), 'Cash due', false],
    [order('pending', 'unshipped', 'bank_transfer'), 'Unpaid', false],
    [order('paid', 'unshipped', 'stripe', 'succeeded'), 'To ship', true],
    [order('fulfilled', 'shipped', 'stripe', 'succeeded'), 'Shipped', false],
    [order('fulfilled', 'delivered', 'stripe', 'succeeded'), 'Delivered', false],
    [order('completed', 'not_needed', 'cash', 'succeeded', 'pos'), 'Completed', false],
    [order('cancelled', 'unshipped', 'cod', 'failed'), 'Cancelled', false],
    [order('refunded', 'partial', 'stripe', 'refunded'), 'Refunded', false],
  ]
  for (const [o, label, ships] of cases) {
    it(`${o.status}, ${o.fulfilment}, ${o.payments[0].method}: ${label}`, () => {
      assert.equal(merchantStatus(o).label, label)
      assert.equal(canShip(o), ships)
    })
  }
  it('names the payment', () => {
    const of = (paymentStatus: string, method: string) => paymentLabel({ paymentStatus, status: 'pending', payments: [{ method }] } as never)
    assert.deepEqual([of('unpaid', 'cod'), of('unpaid', 'bank_transfer'), of('paid', 'stripe'), of('partially_refunded', 'stripe')], ['Cash on delivery', 'Unpaid', 'Paid', 'Part refunded'])
  })
})

describe('the orders list address', () => {
  it('old addresses still open the same view, and an unknown one opens All', () => {
    assert.deepEqual(['paid', 'pending', 'fulfilled', 'to_ship', 'nonsense', null].map((s) => orderTab(s).key), ['to_ship', 'unpaid', 'shipped', 'to_ship', 'all', 'all'])
  })
  it('packing slips: each order once, no more than one print holds, nothing that is not an id', () => {
    assert.deepEqual(slipIds('a1,b2,a1,../x,'), ['a1', 'b2'])
    assert.deepEqual(slipIds(null), [])
    const many = Array.from({ length: MAX_SLIPS + 5 }, (_, i) => `id${i}`)
    assert.equal(slipIds(new URL(`http://x${packingSlipsPath(many)}`).searchParams.get('ids')).length, MAX_SLIPS)
  })
})

describe('order history in words', () => {
  const base = { id: '1', message: null, data: null, by: null, createdAt: '' }
  const money = (n: number) => `Rs ${n}`
  it('says what was sent, refunded and written', () => {
    assert.deepEqual(eventText({ ...base, type: 'shipped', data: { carrier: 'TCS', trackingNumber: '77', items: [{ title: 'Shirt', quantity: 2 }] } }, money), { title: 'Shipped', detail: '2 × Shirt, TCS, tracking number 77' })
    assert.deepEqual(eventText({ ...base, type: 'refunded', data: { amount: 500, reason: 'Torn', items: [] } }, money), { title: 'Refunded Rs 500', detail: 'Torn' })
    assert.equal(eventText({ ...base, type: 'note', message: 'Call first' }, money).detail, 'Call first')
  })
  it('says when an email did not go out', () => {
    const mail = (status: string) => emailText({ id: '1', kind: 'shipped', to: 'a@b.pk', status, sentAt: null, createdAt: '' } as never)
    assert.equal(mail('sent').title, 'Email sent: Order shipped')
    assert.deepEqual([mail('failed').failed, mail('skipped').failed, mail('pending').failed], [true, true, false])
  })
})
