// Reports and Money in a real browser: a sale and a refund show the same figures on both pages and in the files,
// the period lives in the address, and a period longer than the plan allows says so.
// Run: WEB=... API_ROOT=... node e2e/reports.e2e.mjs, then backend/scripts/cleanup-test-data.ts.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const email = `e2e-reports-${suffix}@example.com`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const api = async (method, path, token, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return res.json().catch(() => null)
}

const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Report shop', storeSlug: `e2e-reports-${suffix}`, currency: 'PKR' })
const id = (await api('GET', '/users/me/stores', token))[0].id
const lamp = (await api('POST', `/stores/${id}/products`, token, { title: 'Brass Lamp', price: 1000, costPrice: 600, stock: 20, category: 'Home' })).id
await api('POST', `/stores/${id}/pos/shift/open`, token, { openingFloat: 0 })
const sell = (quantity) => api('POST', `/stores/${id}/pos/sales`, token, { items: [{ productId: lamp, quantity }], payments: [{ method: 'cash', amount: 1000 * quantity }] })
await sell(3)
const back = await sell(1)
await api('POST', `/stores/${id}/pos/sales/${back.id}/returns`, token, { items: [{ orderItemId: back.items[0].id, quantity: 1 }] })

const browser = await chromium.launch()
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL('**/admin/**')
  const file = async (name) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    return readFileSync(await download.path(), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','))
  }

  await page.goto(`${WEB}/admin/reports`)
  await page.getByRole('region', { name: 'Key figures' }).waitFor()
  check('reports: 4,000 sold less 1,000 refunded is 3,000', /3,000/.test(await page.getByRole('region', { name: 'Key figures' }).innerText()))
  check('reports: profit on what was kept', /1,200/.test(await page.getByRole('region', { name: 'Other figures' }).innerText()))
  const days = await file('Export sales per day')
  check('reports: the day file has 30 days and adds up to the page', days.length === 30 && days.reduce((s, r) => s + Number(r[6]), 0) === 3000, `${days.length} days`)
  const products = await file('Export every product sold')
  check('reports: the product file has the units kept', products.length === 1 && products[0][0] === 'Brass Lamp' && products[0][1] === '3')

  await page.getByRole('button', { name: 'Dates' }).click()
  await page.getByLabel('From').waitFor()
  check('period: choosing dates starts from the period shown and puts it in the address', /from=\d{4}-\d\d-\d\d&to=/.test(page.url()))
  await page.goto(`${WEB}/admin/reports?from=2026-01-05&to=2026-01-09`)
  await page.getByText('No sales in this period.').waitFor()
  check('period: a shared address opens its own dates', (await page.getByLabel('From').inputValue()) === '2026-01-05')
  await page.getByRole('button', { name: '90 days' }).click()
  await page.getByText(/plan can report on up to 30 days/).waitFor()
  check('period: longer than the plan allows says so and shows 30 days', (await page.getByRole('button', { name: '30 days' }).getAttribute('aria-pressed')) === 'true')

  await page.getByRole('link', { name: 'Money', exact: true }).click()
  await page.getByRole('region', { name: 'Received' }).waitFor()
  check('money: received after refunds matches the sales report', /3,000/.test(await page.getByRole('region', { name: 'Received' }).innerText()))
  check('money: cash received and refunded', /4,000[\s\S]*1,000/.test(await page.getByRole('row', { name: /Cash/ }).innerText()))
  const money = await file('Export every payment and refund')
  check('money: the file has every movement and adds up', money.length === 3 && money.reduce((s, r) => s + Number(r[4]), 0) === 3000)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['reports', 'reports/money']) {
    await page.goto(`${WEB}/admin/${path}?from=2026-12-01&to=2026-12-20`)
    await page.getByLabel('From').waitFor()
    await page.waitForLoadState('networkidle')
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(`phone: ${path} with chosen dates fits`, over <= 0, `${over}px too wide`)
  }
  check('no script errors', problems.length === 0, problems[0])
} catch (e) {
  check('browser journey', false, e.message.split('\n')[0])
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
