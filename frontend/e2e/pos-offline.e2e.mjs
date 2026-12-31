// The register without the internet, in a real browser: it goes on selling for cash, survives a reload, and every
// sale reaches ZYRO once. Also: a register at a second location, receipts by email and WhatsApp, the shift report.
// Run: WEB=<a built site> API_ROOT=... node e2e/pos-offline.e2e.mjs, then backend/scripts/cleanup-test-data.ts.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { emailTo } from './openShop.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const suffix = Date.now().toString(36)
const slug = `e2e-offline-${suffix}`
const email = `${slug}@example.com`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const api = async (method, path, token, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return res.json().catch(() => null)
}

const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Chai corner', storeSlug: slug, currency: 'PKR' })
const id = (await api('GET', '/users/me/stores', token))[0].id
await fetch(`${requiredAddress('API_ROOT')}/__e2e/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId: id, kind: 'subscription', plan: 'BUSINESS' }) })
const add = async (title, price, sku) => (await api('POST', `/stores/${id}/products`, token, { title, price, stock: 40, category: 'Tea', sku })).id
const tea = await add('Green tea', 250, '4006381333931')
await add('Tea cup', 400, 'CUP-1')
await api('POST', `/stores/${id}/discount-codes`, token, { code: 'Big basket', automatic: true, type: 'percentage', value: 10, minSubtotal: 1000 })
const stall = (await api('POST', `/stores/${id}/locations`, token, { name: 'Market stall' })).id
const sales = async () => (await api('GET', `/stores/${id}/pos/sales?limit=100`, token)).data
const stock = async () => (await api('GET', `/stores/${id}/pos/products?code=4006381333931`, token))[0].stock

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => {
  window.__prints = 0
  window.print = () => window.__prints++
})
const page = await context.newPage()
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const shot = (name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null)
const bar = page.getByRole('status').filter({ hasText: /internet|Sending|sent/ })
const scan = async (code, times = 1) => {
  const search = page.getByLabel('Scan a SKU or search products')
  for (let i = 0; i < times; i++) {
    await search.fill(code)
    await search.press('Enter')
    await page.waitForFunction(() => document.querySelector('#pos-search').value === '')
  }
}
/** Rings up what is in the sale for cash and gives back the receipt's text. */
const finish = async () => {
  await page.getByRole('button', { name: /^Charge Rs/ }).click()
  await page.getByRole('button', { name: /^Complete sale/ }).click()
  await page.getByRole('heading', { name: 'Sale complete' }).waitFor()
  const text = await page.getByRole('article', { name: /^Receipt/ }).first().innerText()
  return text
}
const next = () => page.getByRole('button', { name: 'New sale' }).click()

try {
  await page.goto(`${WEB}/pos/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password123')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()

  // 1. Where the register stands.
  await page.getByRole('heading', { name: 'Open the register' }).waitFor()
  await page.getByLabel('Location').selectOption({ label: 'Market stall' })
  await page.getByLabel(/Starting cash/).fill('100')
  await page.getByRole('button', { name: 'Open shift' }).click()
  await page.getByRole('button', { name: /^Green tea/ }).waitFor()
  check('a register can open at another location, with that location\'s stock', await page.getByRole('button', { name: /^Green tea.*Out of stock/ }).isDisabled())
  await page.getByRole('button', { name: /Account menu/ }).click()
  await page.getByRole('button', { name: 'This register' }).click()
  await page.getByRole('dialog').getByLabel('Location').selectOption({ label: 'Main Store' })
  await page.getByRole('dialog').getByLabel('Print a receipt after every sale').check()
  await shot('device')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('heading', { name: 'Open the register' }).waitFor()
  check('moved to another location, it asks for a shift there', true)
  await page.getByLabel(/Starting cash/).fill('500')
  await page.getByRole('button', { name: 'Open shift' }).click()
  await page.getByRole('button', { name: /^Green tea.*40 in stock/ }).waitFor()

  // 2. An ordinary sale, and its receipt sent.
  await page.getByRole('button', { name: 'Hold', exact: true }).evaluate(() => document.activeElement?.blur())
  await page.keyboard.type('CUP-1')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /^Charge Rs/ }).waitFor()
  check('a scanner works wherever the focus is', (await page.getByLabel('Quantity of Tea cup').count()) === 1)
  await finish()
  await page.waitForFunction(() => window.__prints === 1)
  check('this register prints after every sale', true)
  const wa = decodeURIComponent(await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).replace(/\u00a0/g, ' ')
  check('WhatsApp opens with the receipt written', wa.includes('Chai corner, receipt #1') && wa.includes('Total: Rs 400'), wa)
  await page.getByRole('button', { name: 'Email', exact: true }).click()
  await page.getByLabel("Customer's email").fill(`buyer-${suffix}@mail.zyro-tests.pk`)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Receipt sent to').first().waitFor()
  check('the receipt is emailed to the address the customer gives', /Total: Rs/.test(await emailTo(`buyer-${suffix}@mail.zyro-tests.pk`, /Total: Rs.*/)))
  await next()

  // The page and the prices are kept before the internet goes.
  await page.waitForFunction(async () => (await (await caches.open('zyro-register')).keys()).length > 10, null, { timeout: 20_000 })
  await page.waitForTimeout(500)

  // 3. No internet.
  await context.setOffline(true)
  await bar.filter({ hasText: 'No internet. Keep selling for cash.' }).waitFor()
  check('it says the internet is gone and what still works', true)
  check('the drawer cannot be closed until every sale has arrived', await page.getByRole('button', { name: 'Close shift' }).isDisabled())
  await scan('4006381333931', 4)
  await page.getByRole('button', { name: /^Charge Rs 900/ }).waitFor()
  check('offline, the shop\'s own discount still applies (4 x 250 less 10%)', (await page.getByText('Big basket').count()) === 1)
  await page.getByRole('button', { name: /^Charge Rs/ }).click()
  check('offline, only cash can be taken', (await page.getByRole('button', { name: 'Card', exact: true }).count()) === 0)
  await shot('offline-payment')
  await page.getByRole('button', { name: 'Rs 1,000', exact: true }).click()
  await page.getByRole('button', { name: /^Complete sale/ }).click()
  await page.getByRole('heading', { name: 'Sale complete' }).waitFor()
  const receipt = await page.getByRole('article', { name: /^Receipt/ }).first().innerText()
  const code = /Sale ([0-9A-F]{6})/.exec(receipt)?.[1]
  check('the receipt has a code instead of a number, and the change', !!code && /Change\s*Rs\s100/.test(receipt), receipt.slice(0, 80))
  await shot('offline-receipt')
  await next()
  await bar.filter({ hasText: '1 sale will be sent when it is back.' }).waitFor()
  await shot('offline')

  // 4. A reload without the internet.
  await page.reload()
  await page.getByLabel('Scan a SKU or search products').waitFor({ timeout: 20_000 })
  await bar.filter({ hasText: '1 sale will be sent when it is back.' }).waitFor()
  check('a reload without the internet opens the register again, with the sale still waiting', true)
  for (let i = 0; i < 12; i++) {
    await scan('4006381333931')
    await finish()
    await next()
  }
  await bar.filter({ hasText: '13 sales will be sent when it is back.' }).waitFor()
  check('nothing has reached ZYRO yet', (await sales()).length === 1)

  // 5. The internet is back.
  await context.setOffline(false)
  await bar.waitFor({ state: 'detached', timeout: 30_000 })
  const all = await sales()
  check('back online, every sale has arrived once', all.length === 14 && all.filter((s) => s.tags.includes('offline')).length === 13, `${all.length} sales`)
  check('with the right money', all.reduce((n, s) => n + s.total, 0) === 400 + 900 + 12 * 250, String(all.reduce((n, s) => n + s.total, 0)))
  check('and the right stock', (await stock()) === 40 - 4 - 12, String(await stock()))
  await page.getByRole('link', { name: 'Sales', exact: true }).click()
  await page.getByLabel(/Find a sale/).fill(code)
  await page.getByRole('row', { name: /Rs 900/ }).waitFor()
  check('the code on the offline receipt finds the sale', await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1, null, { timeout: 5000 }).then(() => true, () => false))
  await page.getByRole('link', { name: 'Register', exact: true }).click()

  // 6. The answer to a sale is lost on the way back: ZYRO has it, the register does not know.
  await page.route('**/pos/sales', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    await route.abort('connectionreset')
  }, { times: 1 })
  await scan('4006381333931')
  await finish()
  await next()
  await bar.waitFor({ state: 'detached', timeout: 30_000 })
  check('a sale whose answer was lost is not made twice', (await sales()).length === 15 && (await stock()) === 23, `${(await sales()).length} sales, ${await stock()} left`)

  // 7. The shift, for the manager.
  await page.getByRole('button', { name: 'Close shift' }).click()
  await page.getByLabel(/Cash counted/).fill(String(500 + 400 + 900 + 13 * 250))
  await page.getByRole('button', { name: 'Close shift' }).last().click()
  await page.getByText('The drawer balances exactly.').waitFor()
  check('the drawer balances with the offline sales in it', true)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('link', { name: 'Daily summary' }).click()
  await page.getByRole('button', { name: /^Shift report/ }).last().click()
  const report = page.getByRole('dialog', { name: 'Shift report' })
  await report.getByText('Expected in drawer').waitFor()
  check('the manager reads the whole shift, where it was, and can print it', /Location\s*Main Store/.test(await report.innerText()) && (await report.getByRole('button', { name: 'Print' }).count()) === 1, await report.innerText())
  await shot('shift-report')
  check('no script errors', problems.length === 0, problems.join(' | '))
  check('no stall sale was made by mistake', stall && (await api('GET', `/stores/${id}/pos/shift?locationId=${stall}`, token)).totals.salesCount === 0)
  void tea
} catch (err) {
  failures += 1
  console.log('FAIL  the journey stopped:', String(err.message).split('\n').slice(0, 4).join(' '))
  await page.screenshot({ path: `${SHOTS ?? 'e2e/shots'}/pos-offline-stopped.png` }).catch(() => undefined)
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
