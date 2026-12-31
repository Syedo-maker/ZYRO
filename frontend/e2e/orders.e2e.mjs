// Browser test for the merchant's order work: search, shipping in parcels, notes, tags, packing slips,
// part refunds, drafts, returns, customers, and the shopper's tracking page (receipt and return).
// Setup and addresses are the same as phase2-checkout.e2e.mjs. WEB and API_ROOT must be set.
// Screenshots go to e2e/shots/orders-*.png, at desktop and phone width.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { requiredAddress } from './addresses.mjs'

const API = `${requiredAddress('API_ROOT')}/api/v1`
const WEB = requiredAddress('WEB')
const SHOTS = path.join(import.meta.dirname, 'shots')
fs.mkdirSync(SHOTS, { recursive: true })

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) failures++
}
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    failures++
    console.log(`FAIL  ${name}  (${String(e.message).split('\n').slice(0, 3).join(' ')})`)
  }
}
const shows = (locator) => locator.first().waitFor({ timeout: 8000 }).then(() => true, () => false)

async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  const json = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${text.slice(0, 200)}`)
  return json
}

// ---- A shop with stock, delivery and both ways to pay without a card ----
const suffix = Date.now().toString(36)
const email = `e2e-orders-${suffix}@example.com`
const token = (await api('POST', '/auth/register', { body: { email, password: 'password123', storeName: 'Lahore Mugs', storeSlug: `e2e-orders-${suffix}` } })).accessToken
const storeId = (await api('GET', '/users/me/stores', { token }))[0].id
const product = (title, price, stock) => api('POST', `/stores/${storeId}/products`, { token, body: { title, price, stock, category: 'kitchen' } })
const mug = await product('Ceramic Mug', 12.5, 50)
await product('Art Poster', 20, 50)
await api('PATCH', `/stores/${storeId}/payments/settings`, {
  token,
  body: { codEnabled: true, bankTransferEnabled: true, bankAccountName: 'Lahore Mugs', bankAccountNumber: 'PK00TEST11112222', bankName: 'Test Bank' },
})
const posterId = (await api('GET', `/stores/${storeId}/products?limit=50`, { token })).data.find((p) => p.title === 'Art Poster').id

/** An order made the way a merchant makes one for a customer who phoned. */
async function placeOrder(name, phone, payment, items = [[mug.id, 3], [posterId, 1]]) {
  const draft = await api('POST', `/stores/${storeId}/draft-orders`, {
    token,
    body: {
      name, phone, email: `${name.split(' ')[0].toLowerCase()}-${suffix}@example.com`,
      address: { line1: '14 Mall Road', line2: '', city: 'Lahore', state: '', postalCode: '54000', country: 'PK' },
      items: items.map(([productId, quantity]) => ({ productId, quantity })), shippingAmount: 5, discountAmount: 0,
    },
  })
  const placed = await api('POST', `/stores/${storeId}/draft-orders/${draft.id}/place`, { token, body: { payment } })
  return api('GET', `/stores/${storeId}/orders/${placed.orderId}`, { token })
}
const first = await placeOrder('Ayesha Khan', '0300 1234567', 'paid_other')
const transfer = await placeOrder('Bilal Ahmed', '0301 7654321', 'bank_transfer', [[mug.id, 1]])
const cash = await placeOrder('Sana Tariq', '0302 5550000', 'cod', [[posterId, 2]])

const browser = await chromium.launch()
const errors = []
const expected = /Failed to load resource: the server responded with a status of (401|404)/
async function open(label, width, height, extra = {}) {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width, height }, acceptDownloads: true, ...extra })
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  page.on('console', (m) => m.type() === 'error' && !expected.test(m.text()) && errors.push(`[${label}] ${m.text()}`))
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror ${e.message}`))
  return page
}
async function login(page) {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL('**/admin/**')
}
const shot = async (page, name) => {
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOTS, `orders-${name}.png`), fullPage: true })
}

const admin = await open('admin', 1440, 1000)
const main = admin.getByRole('main')
const dialog = admin.getByRole('dialog')
const region = (name) => admin.getByRole('region', { name, exact: true })

await step('orders list', async () => {
  await login(admin)
  await admin.goto(`${WEB}/admin/orders`)
  check('list: three orders with their customers', (await shows(admin.getByRole('row', { name: /#1.*Ayesha Khan/ }))) && (await shows(admin.getByRole('row', { name: /#3.*Sana Tariq/ }))))
  await shot(admin, 'list')
  await admin.getByLabel('Search orders').fill('0301 7654321')
  await admin.getByRole('link', { name: '#1', exact: true }).waitFor({ state: 'detached' })
  check('list: a phone number finds the order', await shows(admin.getByRole('row', { name: /#2.*Bilal Ahmed/ })))
  await admin.getByLabel('Search orders').fill('')
  await admin.getByRole('link', { name: '#1', exact: true }).waitFor()
  await admin.getByRole('checkbox', { name: 'Choose order #1' }).check()
  await admin.getByRole('checkbox', { name: 'Choose order #3' }).check()
  await shot(admin, 'list-chosen')
  await admin.getByRole('button', { name: 'Add tag' }).click()
  await dialog.getByLabel('Tag').fill('gift')
  await shot(admin, 'list-tag')
  await dialog.getByRole('button', { name: 'Add tag' }).click()
  await dialog.waitFor({ state: 'hidden' })
  const [download] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Export' }).click()])
  const csv = fs.readFileSync(await download.path(), 'utf8')
  check('list: the export holds every order', /Ayesha Khan/.test(csv) && /Sana Tariq/.test(csv), csv.split('\n')[0].slice(0, 120))
})

await step('one order: parcels, notes, tags', async () => {
  await admin.goto(`${WEB}/admin/orders/${first.id}`)
  await admin.getByRole('heading', { level: 1, name: 'Order #1' }).waitFor()
  check('order: the tag added from the list is here', await shows(region('Tags').getByText('gift')))
  await shot(admin, 'order')
  await region('Shipping').getByRole('button', { name: 'Mark as shipped' }).click()
  await dialog.getByLabel('Ceramic Mug').fill('2')
  await dialog.getByLabel('Art Poster').fill('0')
  await dialog.getByLabel('Courier (optional)').fill('TCS')
  await dialog.getByLabel('Tracking number (optional)').fill('T-100')
  await shot(admin, 'order-ship')
  await dialog.getByRole('button', { name: 'Mark as shipped' }).click()
  await dialog.waitFor({ state: 'hidden' })
  check('order: one parcel left, the rest still waits', (await shows(region('Shipping').getByText('tracking number T-100'))) && (await shows(region('Shipping').getByText('To ship', { exact: true }))))
  await region('Shipping').getByRole('button', { name: 'Mark as delivered' }).click()
  check('order: the parcel is delivered', await shows(region('Shipping').getByText(/delivered/i)))
  await region('History').getByLabel('Note for your team').fill('Leave with the guard')
  await admin.getByRole('button', { name: /add note/i }).click()
  check('order: the note is in the history', await shows(region('History').getByText('Leave with the guard')))
  await shot(admin, 'order-part-shipped')
})

await step('part refund', async () => {
  await main.getByRole('button', { name: 'Refund', exact: true }).click()
  await dialog.waitFor()
  await dialog.getByLabel(/Ceramic Mug/).first().fill('1')
  await dialog.getByRole('button', { name: /^Refund \$/ }).waitFor()
  await dialog.getByLabel('Reason (optional)').fill('One arrived broken')
  await shot(admin, 'order-refund')
  await dialog.getByRole('button', { name: /^Refund \$/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  check('refund: the money and the reason are on the order', await shows(region('Payment').getByText(/One arrived broken/)))
  await shot(admin, 'order-refunded')
})

await step('packing slips', async () => {
  await admin.goto(`${WEB}/admin/orders/packing-slips?ids=${first.id},${cash.id}`)
  check('slips: one for each order', (await shows(admin.getByRole('article', { name: 'Packing slip for order 1' }))) && (await shows(admin.getByRole('article', { name: 'Packing slip for order 3' }))))
  check('slips: a cash order says what to collect', await shows(admin.getByRole('article', { name: 'Packing slip for order 3' }).getByText('Cash to collect')))
  await shot(admin, 'slips')
  await admin.emulateMedia({ media: 'print' })
  check('slips: the menu is not printed', !(await admin.getByRole('navigation').first().isVisible()) && !(await admin.getByRole('button', { name: 'Print' }).isVisible()))
  await admin.pdf({ path: path.join(SHOTS, 'orders-slips.pdf'), format: 'A4' })
  await shot(admin, 'slips-print')
  await admin.emulateMedia({ media: null })
})

await step('create an order for a customer', async () => {
  await admin.goto(`${WEB}/admin/orders`)
  await admin.getByRole('link', { name: 'Create order' }).click()
  await admin.getByRole('heading', { level: 1, name: 'Create order' }).waitFor()
  await admin.getByLabel('Add a product').fill('mug')
  await admin.getByRole('option', { name: /Ceramic Mug/ }).or(admin.getByRole('button', { name: /^Ceramic Mug/ })).first().click()
  await admin.getByLabel('Quantity of Ceramic Mug').fill('2')
  await admin.getByLabel('Name', { exact: true }).fill('Omar Farooq')
  await admin.getByLabel('Phone', { exact: true }).fill('0333 4445566')
  await admin.getByLabel('Address', { exact: true }).fill('9 Canal View')
  await admin.getByLabel('City', { exact: true }).fill('Lahore')
  await shot(admin, 'draft')
  await admin.getByRole('button', { name: 'Save as draft' }).click()
  await admin.waitForURL('**/admin/orders/drafts')
  check('drafts: the saved draft waits here', await shows(admin.getByText('Omar Farooq')))
  await shot(admin, 'drafts')
  await admin.getByRole('link', { name: /Omar Farooq/ }).first().click()
  await admin.getByRole('button', { name: 'Create order' }).click()
  await dialog.getByText('Total', { exact: true }).waitFor()
  await dialog.getByLabel('Cash on delivery').check()
  await shot(admin, 'draft-place')
  await dialog.getByRole('button', { name: 'Create order' }).click()
  check('drafts: the draft becomes order #4', await shows(admin.getByRole('heading', { level: 1, name: 'Order #4' })))
})

const track = await open('tracking', 1280, 900)
await step('tracking page: receipt for a bank transfer', async () => {
  await track.goto(`${WEB}/track/${transfer.trackingToken}`)
  check('tracking: shows where to send the money', await shows(track.getByText('PK00TEST11112222')))
  await shot(track, 'track-transfer')
  await track.getByLabel('Screenshot').setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: await track.screenshot() })
  await track.getByLabel('Amount you sent').fill('17.5')
  await track.getByRole('button', { name: 'Send receipt' }).click()
  check('tracking: the receipt is with the shop', await shows(track.getByText('Your receipt is with the shop.')))
})

await step('tracking page: ask to return, then the merchant answers', async () => {
  await track.goto(`${WEB}/track/${first.trackingToken}`)
  check('tracking: the parcel and its number', await shows(track.getByText(/T-100/)))
  await track.getByRole('button', { name: 'Return items' }).click()
  await track.getByLabel('Ceramic Mug').fill('1')
  await track.getByLabel('Why are you returning it?').fill('The colour is different')
  await shot(track, 'track-return')
  await track.getByRole('button', { name: 'Send return request' }).click()
  check('tracking: the request is shown', await shows(track.getByRole('region', { name: 'Your return' })))
  await shot(track, 'track-return-sent')

  await admin.goto(`${WEB}/admin/dashboard`)
  check('home: a return to answer is on the list', await shows(main.getByRole('link', { name: /return/i })))
  await shot(admin, 'home')
  await admin.goto(`${WEB}/admin/returns`)
  await admin.getByText('The colour is different').waitFor()
  await shot(admin, 'returns')
  await admin.getByRole('button', { name: 'Approve return' }).click()
  await dialog.getByLabel('How should they send it back? (optional)').fill('Send it with TCS to our shop')
  await dialog.getByRole('button', { name: 'Approve return' }).click()
  await admin.getByRole('link', { name: 'Refund items' }).click()
  await dialog.getByRole('button', { name: /^Refund \$/ }).waitFor()
  await dialog.getByRole('button', { name: /^Refund \$/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await track.reload()
  check('tracking: the shopper sees the refund', await shows(track.getByRole('region', { name: 'Your return' }).getByText('Your return is complete.')))
})

await step('customers', async () => {
  await admin.goto(`${WEB}/admin/customers`)
  check('customers: made from their orders', (await shows(admin.getByRole('link', { name: 'Ayesha Khan' }))) && (await shows(admin.getByRole('link', { name: 'Omar Farooq' }))))
  await shot(admin, 'customers')
  await admin.getByRole('link', { name: 'Ayesha Khan' }).click()
  await admin.getByRole('heading', { level: 1, name: 'Ayesha Khan' }).waitFor()
  await admin.getByRole('textbox', { name: 'Note for your team' }).fill('Prefers WhatsApp')
  await admin.getByRole('button', { name: 'Save note' }).click()
  await shot(admin, 'customer')
  await admin.reload()
  await admin.getByRole('heading', { level: 1, name: 'Ayesha Khan' }).waitFor()
  check('customers: the note is kept', (await admin.getByRole('textbox', { name: 'Note for your team' }).inputValue()) === 'Prefers WhatsApp')
})

await step('store search with the keyboard', async () => {
  await admin.keyboard.press('Control+k')
  await admin.getByLabel('Search orders, customers and products').fill('ayesha')
  await dialog.getByRole('option', { name: /Ayesha Khan/ }).first().waitFor()
  await shot(admin, 'search')
  await admin.keyboard.press('Enter')
  await admin.waitForURL(/\/admin\/(orders|customers)\/[^/]+$/)
  check('search: Enter opens the first result', true)
})

await step('the pages on a phone', async () => {
  const phone = await open('phone', 375, 740, { isMobile: true, hasTouch: true })
  await login(phone)
  const customerId = (await api('GET', `/stores/${storeId}/customers`, { token })).data[0].id
  for (const [name, url] of [
    ['list', '/admin/orders'], ['order', `/admin/orders/${first.id}`], ['slips', `/admin/orders/packing-slips?ids=${first.id}`],
    ['drafts', '/admin/orders/drafts'], ['draft', '/admin/orders/drafts/new'], ['returns', '/admin/returns'],
    ['customers', '/admin/customers'], ['customer', `/admin/customers/${customerId}`],
    ['track', `/track/${first.trackingToken}`], ['track-transfer', `/track/${transfer.trackingToken}`],
  ]) {
    await phone.goto(WEB + url)
    await phone.getByRole('heading', { level: 1 }).first().waitFor()
    await phone.waitForLoadState('networkidle').catch(() => undefined)
    const extra = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(`phone ${name}: no sideways scrolling`, extra <= 0, extra > 0 ? `${extra}px too wide` : '')
    await shot(phone, `phone-${name}`)
  }
})

check('no console errors or uncaught exceptions on any page', errors.length === 0, errors.slice(0, 4).join(' | '))
await browser.close()
console.log(failures === 0 ? '\nAll browser checks passed.' : `\n${failures} browser check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
