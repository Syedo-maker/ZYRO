// The platform admin account in a real browser (2026-12).
//
//   1. A platform admin with no store signs in and lands on the Platform page.
//   2. Turns on two-step login in Your account: the key on screen, the first code, 10 recovery codes shown once.
//   3. Signs in again: a wrong code is refused, the right one works; then with a recovery code.
//   4. Forgot password: the recovery page sends a link (the e2e server's outbox); the reset page asks for
//      the admin rule and a code; the new password and a code sign in.
//   5. The security log lists the sign-ins and the failure; a store owner cannot open the security page.
//   6. The code step and the security page fit a 390px phone. No page errors.
//
// Setup: the e2e server (backend/scripts/e2e-server.ts, which sets a throwaway TWO_FACTOR_KEY) and
// `npm run dev` in the frontend, then:
//   node e2e/admin-security.e2e.mjs        (WEB and API_ROOT point it at other ports)
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { createHmac } from 'node:crypto'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const adminEmail = `e2e-admin-${suffix}@example.com`
const ownerEmail = `e2e-admin-owner-${suffix}@example.com`
const PASSWORD = 'Copper-Kettle-Sings-At-Dawn-7'
const NEW_PASSWORD = 'Lantern-Over-The-Indus-Valley-42'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const visible = (locator) => locator.first().waitFor({ timeout: 15000 }).then(() => true, () => false)
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const e2e = (path, body) => fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const lastEmail = async (to) => {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${ROOT}/__e2e/last-email?to=${encodeURIComponent(to)}`)
    if (res.ok) return res.json()
    await new Promise((r) => setTimeout(r, 150))
  }
  return null
}

// The authenticator app's side (RFC 6238), so the test can type real codes.
function base32Decode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let value = 0
  const out = []
  for (const ch of text.replace(/[\s=]/g, '').toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(ch)
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}
function totp(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const o = h[h.length - 1] & 15
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0')
}
const stepNow = () => Math.floor(Date.now() / 30000)
// Each code works once: wait for a 30-second window not used yet.
let lastStep = 0
async function nextCode(secret) {
  while (stepNow() <= lastStep) await new Promise((r) => setTimeout(r, 1000))
  lastStep = stepNow()
  return totp(secret, lastStep)
}

// A platform admin with no store (made by the e2e server; in real use only `npm run admin -- create` can), and a store owner.
const made = await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })
if (made.status !== 201) throw new Error(`admin account: ${made.status}`)
await e2e('/__e2e/make-admin', { email: adminEmail })
const owner = await api('POST', '/auth/register', { body: { email: ownerEmail, password: 'password123', storeName: 'E2E Admin Owner', storeSlug: `e2e-admin-owner-${suffix}` } })
if (owner.status !== 201) throw new Error(`owner: ${owner.status}`)

const browser = await chromium.launch()
const problems = []
async function page(viewport = { width: 1280, height: 900 }) {
  const p = await (await browser.newContext({ viewport })).newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
async function password(p, email, pw) {
  await p.goto(`${WEB}/login`)
  await p.getByLabel('Email').fill(email)
  await p.getByLabel('Password').fill(pw)
  await p.getByRole('button', { name: 'Log in' }).click()
}
async function signOut(p) {
  // Sign out lives in the account menu (Prompt 9).
  await p.getByRole('button', { name: /^Account menu for / }).click()
  await p.getByRole('button', { name: 'Log out', exact: true }).click()
  await p.waitForURL(/\/(login|$)|\/shop/)
}

let secret = ''
let recoveryCodes = []
{
  const p = await page()
  await password(p, adminEmail, PASSWORD)
  await p.waitForURL(/\/admin\/platform/)
  check('a platform admin with no shop lands on the Platform page', p.url().endsWith('/admin/platform'))

  await p.getByRole('link', { name: 'Security', exact: true }).click()
  await p.getByRole('heading', { name: 'Security', exact: true }).waitFor()
  await p.getByRole('link', { name: 'Turn it on in Your account' }).click()
  await p.getByRole('button', { name: 'Turn on two-step login' }).click()
  await p.getByLabel('Your password').fill(PASSWORD)
  await p.getByRole('button', { name: 'Continue' }).click()
  check('setup shows a QR code', await visible(p.getByRole('img', { name: /QR code/ })))
  await p.getByText('Cannot scan it?').click()
  secret = (await p.getByTestId('two-factor-key').innerText()).replace(/\s/g, '')
  check('and the key to type by hand', /^[A-Z2-7]{32}$/.test(secret), `${secret.length} characters`)
  await p.getByLabel('Code from the app').fill('000000')
  await p.getByRole('button', { name: 'Turn on', exact: true }).click()
  check('a wrong first code is refused', await visible(p.getByText(/did not match/)))
  await p.getByLabel('Code from the app').fill(await nextCode(secret))
  await p.getByRole('button', { name: 'Turn on', exact: true }).click()
  const list = p.getByRole('list', { name: 'Recovery codes' })
  await list.waitFor()
  recoveryCodes = await list.getByRole('listitem').allInnerTexts()
  check('10 recovery codes are shown once', recoveryCodes.length === 10 && recoveryCodes.every((c) => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(c)))
  await p.getByRole('button', { name: 'I saved them' }).click()
  check('two-step login is on', await visible(p.getByRole('button', { name: 'Change two-step login' })))
  await p.getByRole('button', { name: 'Change two-step login' }).click()
  check('and a platform admin cannot turn it off here', (await visible(p.getByText('10 of 10 recovery codes left.'))) && (await p.getByRole('button', { name: 'Turn off' }).count()) === 0)
  await p.keyboard.press('Escape')
  await signOut(p)

  // The second step.
  await password(p, adminEmail, PASSWORD)
  check('after the password, a code is asked for', await visible(p.getByRole('heading', { name: 'Two-step login' })))
  await p.getByLabel('Code from your app').fill('123456')
  await p.getByRole('button', { name: 'Log in' }).click()
  check('a wrong code is refused', await visible(p.getByRole('alert').filter({ hasText: /did not work/ })))
  await p.getByLabel('Code from your app').fill(await nextCode(secret))
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.waitForURL(/\/admin\/account/) // back where they logged out
  check('the right code signs in', true)
  await signOut(p)

  await password(p, adminEmail, PASSWORD)
  await p.getByRole('button', { name: /Use a recovery code/ }).click()
  check('the code page leads to the recovery page', (await p.getByRole('link', { name: 'Lost your codes too?' }).getAttribute('href')) === '/platform-admin/recover')
  await p.getByLabel('Recovery code').fill(recoveryCodes[0].toLowerCase())
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.waitForURL(/\/admin\//)
  check('a recovery code signs in', true)
  await signOut(p)
  await password(p, adminEmail, PASSWORD)
  await p.getByRole('button', { name: /Use a recovery code/ }).click()
  await p.getByLabel('Recovery code').fill(recoveryCodes[0])
  await p.getByRole('button', { name: 'Log in' }).click()
  check('the same recovery code works only once', await visible(p.getByRole('alert').filter({ hasText: /did not work/ })))
  await p.context().close()
}

// Forgot password, by email, with a code.
{
  const p = await page()
  await p.goto(`${WEB}/platform-admin/recover`)
  await p.getByRole('heading', { name: 'Platform admin recovery' }).waitFor()
  await p.getByLabel('Platform admin email').fill(adminEmail)
  await p.getByRole('button', { name: 'Send me a reset link' }).click()
  check('the recovery page sends a reset link', await visible(p.getByText(/If this email is registered/)))
  const mail = await lastEmail(adminEmail)
  const link = mail?.text.match(/https?:\/\/\S+reset-password\?token=[\w-]+/)?.[0]
  check('the email holds a reset link', !!link)
  await p.goto(link.replace(/^https?:\/\/[^/]+/, WEB))
  check('the reset page asks for the admin rule', await visible(p.getByText(/Platform admin account: at least 14 characters/)))
  check('and for a code from the app', await visible(p.getByLabel('Code from your authenticator app')))
  await p.getByLabel('New password').fill(NEW_PASSWORD)
  await p.getByLabel('Type it again').fill(NEW_PASSWORD)
  await p.getByLabel('Code from your authenticator app').fill('000000')
  await p.getByRole('button', { name: 'Save new password' }).click()
  check('a wrong code is refused, and the link still works', await visible(p.getByRole('alert').filter({ hasText: /did not work/ })))
  await p.getByLabel('Code from your authenticator app').fill(await nextCode(secret))
  await p.getByRole('button', { name: 'Save new password' }).click()
  check('the right code changes the password', await visible(p.getByText(/Your password has been changed/)))
  const changed = await lastEmail(adminEmail)
  check('a "password changed" email is sent', changed?.subject === 'Your ZYRO password was changed')

  await password(p, adminEmail, NEW_PASSWORD)
  await p.getByLabel('Code from your app').fill(await nextCode(secret))
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.waitForURL(/\/admin\/platform/)
  check('the new password and a code log in', true)

  await p.goto(`${WEB}/admin/platform/security`)
  const log = p.getByRole('list', { name: 'Security log' })
  await log.waitFor()
  const text = await log.innerText()
  check('the security log lists sign-ins, a failure, the recovery code and the reset', /Logged in/.test(text) && /Failed sign-in/.test(text) && /Recovery code used/.test(text) && /Password changed with a reset link/.test(text))
  check('and no password, code or key', !text.includes(PASSWORD) && !text.includes(NEW_PASSWORD) && !text.includes(secret))
  await p.context().close()
}

// A store owner, and a phone.
{
  const p = await page()
  await password(p, ownerEmail, 'password123')
  await p.waitForURL(/\/admin/)
  await p.goto(`${WEB}/admin/platform/security`)
  check('a shop owner cannot open the security page', await visible(p.getByText('Platform administrators only.')))
  check('and the API refuses them', (await api('GET', '/platform/security/events', { token: owner.json.accessToken })).status === 403)
  await p.context().close()

  const phone = await page({ width: 390, height: 844 })
  await password(phone, adminEmail, NEW_PASSWORD)
  await phone.getByRole('heading', { name: 'Two-step login' }).waitFor()
  const fits = () => phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  check('the code step fits a 390px phone', await fits())
  await phone.getByLabel('Code from your app').fill(await nextCode(secret))
  await phone.getByRole('button', { name: 'Log in' }).click()
  await phone.waitForURL(/\/admin\/platform/)
  await phone.goto(`${WEB}/admin/platform/security`)
  await phone.getByRole('list', { name: 'Security log' }).waitFor()
  check('the security page fits a 390px phone', await fits())
  await phone.context().close()
}

await browser.close()
check('no page errors', problems.length === 0, problems.slice(0, 3).join(' | '))
console.log(failures ? `\n${failures} check(s) failed` : '\nAll admin security checks passed')
process.exit(failures ? 1 : 0)
