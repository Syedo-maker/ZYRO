// The activity of a shop, its data as a file, deleting it and changing your mind, a customer's personal
// data, and deleting your own account (launch plan, phase 8). Run like the other browser tests:
//   WEB=... API_ROOT=... node e2e/shop-data.e2e.mjs
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const PASSWORD = 'password123'
const email = `e2e-data-${suffix}@example.com`
const slug = `e2e-data-${suffix}`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const seen = (locator) => locator.first().waitFor({ timeout: 15000 }).then(() => true, () => false)
async function api(method, path, token, body) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`)
  return res.status === 204 ? null : res.json()
}

const { accessToken } = await api('POST', '/auth/register', null, { email, password: PASSWORD, storeName: 'Data shop', storeSlug: slug })
const [{ id }] = await api('GET', '/users/me/stores', accessToken)
const customer = await api('POST', `/stores/${id}/customers`, accessToken, { name: 'Bilal Ahmed', phone: '03001234567' })

const browser = await chromium.launch()
const problems = []
async function page(viewport = { width: 1280, height: 900 }) {
  const p = await (await browser.newContext({ viewport })).newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
const download = async (p, name) => {
  const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name }).click()])
  return { name: file.suggestedFilename(), json: JSON.parse(readFileSync(await file.path(), 'utf8')) }
}

const p = await page()
await p.goto(`${WEB}/login`)
await p.getByLabel('Email').fill(email)
await p.getByLabel('Password').fill(PASSWORD)
await p.getByRole('button', { name: 'Log in' }).click()
await p.waitForURL(/\/admin/)

await p.goto(`${WEB}/admin/settings`)
await p.getByLabel('Tax rate (%)').fill('17')
await p.getByRole('button', { name: 'Save' }).click()
await p.getByText('Settings saved').first().waitFor()
await p.getByRole('navigation', { name: 'Dashboard' }).getByRole('link', { name: 'Activity' }).click()
check('the change is in the activity, with who made it', await seen(p.getByRole('listitem').filter({ hasText: `${email} set the tax to 17%` })))

await p.goto(`${WEB}/admin/customers/${customer.id}`)
const copy = await download(p, 'Download their data')
check("a customer's data downloads", copy.json.customer.name === 'Bilal Ahmed' && /\.json$/.test(copy.name), copy.name)
await p.getByRole('region', { name: 'Personal data' }).getByRole('button', { name: 'Delete' }).click()
await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
check('their data is deleted', await seen(p.getByText('Their personal data is deleted')))
await p.waitForURL(/\/admin\/customers$/)
check('and they are off the list', await seen(p.getByText('No customers yet')))

await p.goto(`${WEB}/admin/settings`)
const all = await download(p, "Download your shop's data")
check("the shop's data downloads as one file", all.json.store.id === id && Array.isArray(all.json.orders), all.name)
await p.getByRole('button', { name: 'Delete shop' }).click()
const dialog = p.getByRole('dialog')
await dialog.getByLabel('Your password').fill('wrong-one-1')
await dialog.getByRole('button', { name: 'Delete shop' }).click()
check('a wrong password deletes nothing', await seen(dialog.getByText('That is not your password.')))
await dialog.getByLabel('Your password').fill(PASSWORD)
await dialog.getByRole('button', { name: 'Delete shop' }).click()
check('the notice says when, on every page', await seen(p.getByRole('alert').filter({ hasText: /Data shop will be deleted on/ })))
await p.goto(`${WEB}/admin/products`)
check('also on the products page', await seen(p.getByText(/Data shop will be deleted on/)))
await p.getByRole('button', { name: 'Keep my shop' }).click()
check('and it can be kept', await seen(p.getByText(/Your shop stays/)))
await p.waitForTimeout(300)
check('then the notice is gone', (await p.getByText(/Data shop will be deleted on/).count()) === 0)

await p.goto(`${WEB}/admin/account`)
await p.getByRole('button', { name: 'Delete account' }).click()
await dialog.getByLabel('Your password').fill(PASSWORD)
await dialog.getByRole('button', { name: 'Delete account' }).click()
check('an owner deletes the shop before the account', await seen(dialog.getByText(/You own Data shop/)))
await p.context().close()

// A shopper, on a phone. The shop is closed, so its owner opens it for them first.
await fetch(`${API}/stores/${id}/open`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` }, body: '{"open":true}' })
const shopper = `e2e-data-shopper-${suffix}@example.com`
await api('POST', '/auth/register-customer', null, { email: shopper, password: PASSWORD, name: 'Ayesha' })
const m = await page({ width: 390, height: 844 })
await m.goto(`${WEB}/store/${slug}/account/login`)
if (await seen(m.getByLabel('Email'))) {
  await m.getByLabel('Email').fill(shopper)
  await m.getByLabel('Password').fill(PASSWORD)
  await m.getByRole('button', { name: 'Log in' }).click()
  await m.getByRole('button', { name: 'Delete account' }).waitFor()
  check('the account page fits a phone', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  check('a shopper is not asked about two-step login', (await m.getByText('Two-step login').count()) === 0)
  await m.getByRole('button', { name: 'Delete account' }).click()
  await m.getByRole('dialog').getByLabel('Your password').fill(PASSWORD)
  await m.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click()
  check('a shopper deletes their account', await seen(m.getByText('Your account is deleted')))
  const again = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: shopper, password: PASSWORD }) })
  check('and it is gone', again.status === 401)
} else check('the shop shows its log-in page', false)

await browser.close()
check('no page errors', problems.length === 0, problems.slice(0, 3).join(' | '))
process.exit(failures ? 1 : 0)
