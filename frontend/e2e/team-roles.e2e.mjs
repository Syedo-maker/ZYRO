// Staff roles and the email notice, in a real browser (2026-10-22). The owner invites a cashier on the
// Team page; they join from the email with their own password; the cashier sees the catalogue read-only; the owner makes them a Manager from the role
// dropdown, and the same session now has products, stock and the AI tools. While email sending is not
// set up, the Marketing page says so instead of failing silently.
//
// Setup: the backend (npm run dev, without SENDGRID_* in backend/.env) and `npm run dev` in the
// frontend, then:  node e2e/team-roles.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { confirmLink, joinLink } from './openShop.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const ownerEmail = `e2e-roles-${suffix}@example.com`
const staffEmail = `e2e-roles-${suffix}-s@example.com`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const api = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const reg = await api('POST', '/auth/register', { body: { email: ownerEmail, password: 'password123', storeName: `E2E Roles ${suffix}`, storeSlug: `e2e-roles-${suffix}`, currency: 'PKR' } })
const storeId = (await api('GET', '/users/me/stores', { token: reg.json.accessToken })).json[0].id
await api('POST', `/stores/${storeId}/products`, { token: reg.json.accessToken, body: { title: 'Brass Lamp', actualPrice: 3200, stock: 4, category: 'Home' } })

const browser = await chromium.launch()
async function signIn(email, password) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: /log in|log in/i }).click()
  await page.waitForURL(/\/(admin|pos)\//) // a Cashier starts at the register
  return { page, problems }
}

try {
  // ---- The owner invites a cashier
  const o = await signIn(ownerEmail, 'password123')
  await o.page.goto(`${WEB}/admin/team`)
  const rolePick = o.page.getByLabel('Role', { exact: true })
  await rolePick.selectOption('manager')
  check('team: the Manager role says what it covers', await o.page.getByText(/refunds, discounts, orders, products, stock and reports/).isVisible())
  await rolePick.selectOption('cashier')
  await o.page.getByLabel('Email', { exact: true }).fill(staffEmail)
  await o.page.getByRole('button', { name: 'Send invitation' }).click()
  await o.page.getByRole('alert').filter({ hasText: 'Confirm your own email first' }).waitFor()
  check('team: an owner who has not confirmed their email is told to first', true)
  await o.page.goto(await confirmLink(ownerEmail))
  await o.page.getByRole('button', { name: 'Confirm email' }).click()
  await o.page.getByText('is confirmed.').waitFor()
  await o.page.goto(`${WEB}/admin/team`)
  await o.page.getByLabel('Email', { exact: true }).fill(staffEmail)
  await o.page.getByRole('button', { name: 'Send invitation' }).click()
  await o.page.getByText('Invited as a cashier').waitFor()
  check('team: the invitation shows until it is accepted', (await o.page.getByRole('button', { name: `Cancel the invitation to ${staffEmail}` }).count()) === 1)

  // ---- They open the link, choose a password and land at the register
  const link = await joinLink(staffEmail)
  const j = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await j.goto(link)
  await j.getByRole('heading', { name: `Join E2E Roles ${suffix}` }).waitFor()
  await j.getByLabel('Your name').fill('Riley Chen')
  await j.getByLabel('Choose a password').fill('staff-pass-123')
  await j.getByRole('button', { name: 'Join the team' }).click()
  await j.waitForURL(`**/pos/${storeId}`)
  check('join: a new cashier chooses a password and lands at the register', true)
  await j.goto(link)
  await j.getByText('This invitation is no longer valid.', { exact: false }).waitFor()
  check('join: the link works once', true)
  await j.context().close()
  await o.page.reload()
  const role = o.page.getByLabel(`Role for ${staffEmail}`)
  await role.waitFor()
  check('team: the new member shows as a cashier', (await role.inputValue()) === 'cashier')

  // ---- The cashier sees the catalogue read-only
  const s = await signIn(staffEmail, 'staff-pass-123')
  check('cashier: lands on the register after logging in', s.page.url().endsWith(`/pos/${storeId}`))
  await s.page.goto(`${WEB}/admin/products`)
  await s.page.getByRole('row').filter({ hasText: 'Brass Lamp' }).waitFor({ timeout: 15000 })
  check('cashier: no "Add product", and a note saying why', (await s.page.getByRole('link', { name: 'Add product' }).count()) === 0 && (await s.page.getByRole('status').filter({ hasText: 'Products permission' }).count()) === 1)
  await s.page.goto(`${WEB}/admin/team`)
  // The page's code loads on demand, so wait for it before reading (the old check read too early).
  const ownerOnly = await s.page.getByText("Only the shop owner can change the shop's settings.").waitFor({ timeout: 15000 }).then(() => true, () => false)
  check('cashier: the Team page is the owner\'s', ownerOnly)

  // ---- The owner makes them a manager
  await role.selectOption('manager')
  await o.page.getByText(`${staffEmail} is now a manager`).first().waitFor()
  // The list is fetched again after the change; give it a moment to show the saved role.
  let shown = ''
  for (let i = 0; i < 25 && shown !== 'manager'; i++) {
    shown = await role.inputValue()
    if (shown !== 'manager') await o.page.waitForTimeout(200)
  }
  check('team: the owner changes the role from the dropdown, and it is confirmed', shown === 'manager', shown)

  // ---- Same session, next page: the catalogue is theirs now
  await s.page.goto(`${WEB}/admin/products`)
  await s.page.getByRole('link', { name: 'Add product' }).waitFor({ timeout: 15000 })
  await s.page.getByRole('link', { name: 'Edit Brass Lamp' }).waitFor({ timeout: 15000 })
  check('manager: "Add product", Edit and the stock control appear', (await s.page.getByRole('link', { name: 'Edit Brass Lamp' }).count()) === 1 && (await s.page.getByLabel('Stock for Brass Lamp', { exact: true }).count()) === 1)
  check('manager: Categories is in their sidebar', (await s.page.locator('aside a', { hasText: 'Categories' }).count()) === 1)
  await s.page.getByRole('link', { name: 'Edit Brass Lamp' }).click()
  await s.page.getByRole('button', { name: 'Generate description with AI' }).waitFor({ timeout: 15000 })
  check('manager: the AI tools are in the product form', true)
  check('manager: billing stays the owner\'s (not in their sidebar)', (await s.page.locator('aside a', { hasText: 'Plan & billing' }).count()) === 0)

  // ---- The Marketing page says "Email sending is not set up" exactly when it is not
  const emailOn = (await api('GET', `/stores/${storeId}/cart-recovery/performance`, { token: reg.json.accessToken })).json.emailConfigured
  await o.page.goto(`${WEB}/admin/marketing`)
  await o.page.getByText('Abandoned-cart recovery').waitFor({ timeout: 15000 })
  const notice = o.page.getByRole('status').filter({ hasText: 'Email sending is not set up' })
  if (emailOn) {
    check('marketing: with email set up, no "not set up" notice', (await notice.count()) === 0)
  } else {
    await notice.waitFor({ timeout: 15000 })
    check('marketing: "Email sending is not set up", and that no AI allowance is used meanwhile', /Nothing is used from your AI allowance/.test(await notice.innerText()))
  }
  check('no script errors', o.problems.length === 0 && s.problems.length === 0, [...o.problems, ...s.problems][0])
} catch (err) {
  check('browser journey', false, err.message.split('\n')[0])
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
