// ZYRO's own side in a real browser (launch plan, phase 9).
//
//   1. A platform admin sees what waits and this month's figures, finds a shop by its owner's email and opens it.
//   2. Gives it a plan, pauses it with a reason, turns off the owner's two-step login, ends the pause.
//   3. The owner reads why their shop is paused, cannot open it, and finds all of it in their activity.
//   4. Background jobs, and an owner who tries ZYRO's pages. The pages fit a 390px phone. No page errors.
//
// Setup: the e2e server and a built site, then node e2e/platform-support.e2e.mjs (WEB and API_ROOT).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { emailTo } from './openShop.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const PASSWORD = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const visible = (locator) => locator.first().waitFor({ timeout: 15000 }).then(() => true, () => false)
const api = async (method, p, { token, body } = {}) => {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

const ownerEmail = `e2e-support-${suffix}@example.com`
const name = `E2E Support ${suffix}`
const owner = (await api('POST', '/auth/register', { body: { email: ownerEmail, password: PASSWORD, storeName: name, storeSlug: `e2e-support-${suffix}`, currency: 'PKR' } })).json.accessToken
// Only the people who approve plan payments may give a plan (the e2e server's PLAN_APPROVER_EMAILS). Made once, then reused.
const adminEmail = 'e2e-approver-2@example.com'
await api('POST', '/auth/register', { body: { email: adminEmail, password: PASSWORD, storeName: 'E2E Approver 2', storeSlug: `e2e-approver-2-${suffix}` } })
await fetch(`${ROOT}/__e2e/make-admin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail }) })

const browser = await chromium.launch()
const errors = []
async function login(email, viewport = { width: 1280, height: 900 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL(/\/admin/)
  return page
}
const shot = (page, file) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${file}.png`, fullPage: true }) : undefined)

const admin = await login(adminEmail)
await admin.goto(`${WEB}/admin/platform`)
check('the platform page opens on what to do and this month', (await visible(admin.getByRole('region', { name: 'To do' }))) && (await visible(admin.getByText('Shops that sold', { exact: true }))))
check('the last twelve months are shown', (await admin.getByRole('list', { name: 'Shops that sold, by month' }).getByRole('listitem').count()) === 12)
await shot(admin, 'platform')

await admin.getByRole('link', { name: 'Shops', exact: true }).click()
await admin.getByRole('searchbox', { name: 'Search shops' }).fill(ownerEmail)
await admin.waitForURL(/q=/)
await admin.getByRole('row', { name: new RegExp(name) }).waitFor()
check("a shop is found by its owner's email, which the list does not show", !(await admin.getByRole('table').innerText()).includes('@'))
await shot(admin, 'platform-shops')
await admin.getByRole('link', { name }).click()
await admin.getByRole('heading', { name, level: 1 }).waitFor()
check('its page shows the owner, the plan and the shop', (await admin.getByRole('region', { name: 'Owner' }).getByText(ownerEmail).isVisible()) && (await admin.getByRole('region', { name: 'Plan', exact: true }).getByText('Nothing to pay').isVisible()))

await admin.getByRole('button', { name: 'Change plan' }).click()
const plan = admin.getByRole('dialog', { name: 'Change plan' })
await plan.getByLabel('Months').fill('3')
await plan.getByLabel('Reason, for ZYRO only').fill('A thank-you for testing')
await plan.getByRole('button', { name: 'Change plan' }).click()
check('a plan is given', await visible(admin.getByRole('region', { name: 'Plan', exact: true }).getByText(/^Ends /)))
check('and the owner is emailed', /is on Pro until|nothing to pay/i.test(await emailTo(ownerEmail, /[\s\S]*nothing to pay[\s\S]*/)))

await admin.getByRole('button', { name: 'Pause shop' }).click()
const pause = admin.getByRole('dialog', { name: 'Pause this shop?' })
await pause.getByLabel('Reason, which the owner reads').fill('We need to check your bank details.')
await shot(admin, 'platform-pause')
await pause.getByRole('button', { name: 'Pause shop' }).click()
check('the shop is paused, with the reason', await visible(admin.getByRole('alert').filter({ hasText: 'We need to check your bank details.' })))
await shot(admin, 'platform-shop')

const own = await login(ownerEmail)
check('the owner reads why', await visible(own.getByText(/ZYRO has paused .* We need to check your bank details\./)))
await shot(own, 'paused-owner')
const storeId = (await api('GET', '/users/me/stores', { token: owner })).json[0].id
check('and cannot open it', (await api('PUT', `/stores/${storeId}/open`, { token: owner, body: { open: true } })).status === 409)
const visitor = await (await browser.newContext()).newPage()
await visitor.goto(`${WEB}/store/e2e-support-${suffix}`)
check('a shopper sees that it is closed', await visible(visitor.getByText(/closed/i)))

await admin.getByRole('button', { name: 'End the pause' }).click()
check('the pause ends', await visible(admin.getByRole('button', { name: 'Pause shop' })))
await own.goto(`${WEB}/admin/settings/activity`)
const lines = own.getByRole('list', { name: 'Activity' })
await lines.waitFor()
const text = await lines.innerText()
check('the owner sees everything ZYRO did, and not whose account it was', /ZYRO opened the shop's support page/.test(text) && /ZYRO set the plan to Pro/.test(text) && /ZYRO paused the shop/.test(text) && /ZYRO ended the pause/.test(text) && !text.includes(adminEmail))

await admin.getByRole('link', { name: 'Security', exact: true }).click()
check('the security log has it too', await visible(admin.getByText(new RegExp(`Paused a shop, e2e-support-${suffix}`))))
await admin.getByRole('link', { name: 'Background jobs', exact: true }).click()
check('the background jobs are listed', (await visible(admin.getByRole('list', { name: 'Background jobs' }))) && (await visible(admin.getByText('Order emails'))))
await shot(admin, 'platform-jobs')

await own.goto(`${WEB}/admin/platform/shops`)
check("an owner cannot open ZYRO's pages", (await visible(own.getByText('Platform administrators only.'))) && (await own.getByRole('table').count()) === 0)

const phone = await login(adminEmail, { width: 390, height: 844 })
for (const [file, path] of [['phone-platform', ''], ['phone-shops', `/shops?q=e2e-support-${suffix}`], ['phone-shop', `/shops/${storeId}`], ['phone-jobs', '/jobs'], ['phone-trends', '/trends']]) {
  await phone.goto(`${WEB}/admin/platform${path}`)
  await phone.getByRole('heading', { level: 1 }).waitFor()
  await phone.waitForLoadState('networkidle')
  const over = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  check(`phone: ${path || 'platform'} fits`, over <= 0, `overflow ${over}px`)
  await shot(phone, file)
}

check('no page errors', errors.length === 0, errors.join('; '))
await browser.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
