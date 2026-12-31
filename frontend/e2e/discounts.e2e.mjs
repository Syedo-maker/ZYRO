// Discounts in a real browser: the owner makes an automatic offer, a buy-and-get offer and a code, and a shopper gets
// them in the cart, at checkout and at the register.
// Run: WEB=... API_ROOT=... node e2e/discounts.e2e.mjs, then backend/scripts/cleanup-test-data.ts.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const suffix = Date.now().toString(36)
const slug = `e2e-discounts-${suffix}`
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

const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Offer shop', storeSlug: slug, currency: 'PKR' })
const id = (await api('GET', '/users/me/stores', token))[0].id
await api('PATCH', `/stores/${id}/payments/settings`, token, { codEnabled: true })
const add = async (title, price) => (await api('POST', `/stores/${id}/products`, token, { title, price, stock: 50, category: 'Home' })).id
const lamp = await add('Brass Lamp', 1000)
await add('Clay Cup', 300)

const browser = await chromium.launch()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) : null)
try {
  const problems = []
  const open = async (width, height) => {
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    return page
  }
  const page = await open(1440, 900)
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL('**/admin/**')

  await page.goto(`${WEB}/admin/marketing`)
  const dialog = page.getByRole('dialog')
  const start = () => page.getByRole('button', { name: 'Create discount', exact: true }).click()
  const finish = async () => {
    await dialog.getByRole('button', { name: 'Create discount' }).click()
    await dialog.waitFor({ state: 'detached' })
  }
  await start()
  await dialog.getByText('Applies by itself').click()
  await dialog.getByLabel('Name shoppers see').fill('Eid sale')
  await dialog.getByLabel('Percent', { exact: true }).fill('10')
  await dialog.getByText('Limits and dates').click()
  check('create: an automatic discount is not asked for a usage limit', (await dialog.getByLabel('Usage limit').count()) === 0)
  await shot(page, 'create-automatic')
  await finish()
  await start()
  await dialog.getByLabel('Code', { exact: true }).fill('cups')
  await dialog.getByText('Buy some, get some free').click()
  await dialog.getByLabel(/^Only on these products/).fill('Clay')
  await dialog.getByRole('option', { name: 'Clay Cup' }).click()
  await dialog.getByText('Limits and dates').click()
  await dialog.getByLabel('Once per customer').check()
  await shot(page, 'create-buy-get')
  await finish()
  const row = (name) => page.getByRole('row').filter({ hasText: name })
  check('list: says what each one does', /Automatic[\s\S]*10% off/.test(await row('Eid sale').innerText()) && (await row('CUPS').innerText()).includes('Buy 2, get 1 free, once per customer'))
  await start()
  await dialog.getByLabel('Code', { exact: true }).fill('LATER')
  await dialog.getByText('Free delivery', { exact: true }).click()
  await dialog.getByText('Limits and dates').click()
  await dialog.getByLabel('First day').fill('2030-01-01')
  await finish()
  check('list: one that has not begun says so', (await row('LATER').innerText()).includes('Not started'))
  await shot(page, 'marketing')

  const buyer = await open(1280, 900)
  const shop = `${WEB}/store/${slug}`
  await buyer.goto(`${shop}/products/${lamp}`)
  await buyer.getByRole('button', { name: 'Add to cart' }).first().click()
  await buyer.getByRole('link', { name: /^Cart/ }).waitFor()
  await buyer.waitForTimeout(500)
  await buyer.goto(`${shop}/cart`)
  const summary = buyer.getByRole('complementary', { name: 'Order summary' })
  await summary.getByText('Eid sale').waitFor()
  check('cart: the offer is taken off without a code', /900/.test(await summary.innerText()), await summary.innerText())
  await shot(buyer, 'cart')
  await buyer.goto(`${shop}/checkout`)
  await summary.getByText('Eid sale').waitFor()
  await buyer.getByLabel('Discount code').fill('CUPS')
  await buyer.getByRole('button', { name: 'Apply', exact: true }).click()
  await buyer.getByText(/needs 3 of the offer's items/).waitFor()
  check('checkout: a code that does not fit says why, and the offer stays', await summary.getByText('Eid sale').isVisible())
  await shot(buyer, 'checkout')

  await page.goto(`${WEB}/pos`)
  await page.waitForLoadState('networkidle')
  await api('POST', `/stores/${id}/pos/shift/open`, token, { openingFloat: 0 })
  await page.reload()
  await page.getByRole('button', { name: /Brass Lamp/ }).first().click()
  await page.getByText('Eid sale').waitFor()
  check('register: the same offer applies, by name', /900/.test(await page.locator('body').innerText()))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${WEB}/admin/marketing`)
  await row('Eid sale').waitFor()
  check('phone: the list fits', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await start()
  await dialog.getByText('Buy some, get some free').click()
  await shot(page, 'phone-create')
  check('phone: the form fits', await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth))
  check('no page errors', problems.length === 0, problems.join('; '))
} finally {
  await browser.close()
}
console.log(failures ? `${failures} failed` : 'All passed')
process.exit(failures ? 1 : 0)
