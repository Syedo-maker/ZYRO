// Plan buttons (Prompt 9, Issue 2): on Plan and billing, every plan and AI pack button either works or
// is visibly disabled with a short, honest reason right under it, never silently dead. Managers and
// Cashiers are told only the owner can change the plan. The landing page names Stripe only when card
// payments really exist, and a signed-in owner's plan buttons there go to their own plans.
//
// The ways to pay are taken from the server's own answers and then, for each scenario, rewritten in the
// browser (none, transfer only, card), so all three states are checked on any e2e server.
//
// Setup: the usual e2e server and Vite (or the spare ports below), then:
//   WEB=http://localhost:5180 node e2e/plan-buttons.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${WEB}/api/v1`
const suffix = Date.now().toString(36)
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
/** Waits for a locator and names the check if it never appears, instead of throwing a bare timeout. */
async function appears(label, locator, timeout = 15000) {
  try {
    await locator.first().waitFor({ timeout })
    return true
  } catch {
    check(label, false, 'did not appear')
    return false
  }
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

const ownerEmail = `e2e-planbtn-${suffix}@example.com`
const reg = await api('POST', '/auth/register', { body: { email: ownerEmail, password: 'password123', storeName: `E2E Plan Buttons ${suffix}`, storeSlug: `e2e-planbtn-${suffix}`, currency: 'PKR' } })
const token = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token })).json[0].id
for (const role of ['manager', 'cashier']) {
  const r = await api('POST', `/stores/${storeId}/staff`, { token, body: { email: `e2e-planbtn-${role}-${suffix}@example.com`, name: `E2E ${role}`, password: 'staff-pass-123', role } })
  if (r.status !== 201) check(`setup: the ${role} account is created`, false, String(r.status))
}

const SCENARIOS = {
  none: { card: false, transfer: false },
  transfer: { card: false, transfer: true },
  card: { card: true, transfer: false },
}

const browser = await chromium.launch()

/** A signed-in page whose billing answers say `payments` are set up. */
async function signedIn(email, password, viewport, payments) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  if (payments) {
    await page.route('**/api/v1/stores/*/billing', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const res = await route.fetch()
      const body = await res.json()
      await route.fulfill({ response: res, json: { ...body, billingConfigured: payments.card } })
    })
    await page.route('**/api/v1/stores/*/plan-payments', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const res = await route.fetch()
      const body = await res.json()
      await route.fulfill({ response: res, json: { ...body, configured: payments.transfer } })
    })
  }
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: /log in|sign in/i }).click()
  await page.waitForURL(/\/(admin|pos)/, { timeout: 20000 })
  return { page, context, problems }
}

try {
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    // ---- Owner, no payments set up: disabled, with the reason next to the button
    {
      const { page, context, problems } = await signedIn(ownerEmail, 'password123', viewport, SCENARIOS.none)
      await page.goto(`${WEB}/admin/billing`)
      if (await appears(`${vw}: billing page loads`, page.getByRole('region', { name: 'Pro plan' }))) {
        const pro = page.getByRole('button', { name: 'Choose Pro' })
        const business = page.getByRole('button', { name: 'Choose Business' })
        check(`${vw} none: Choose Pro is visibly disabled`, (await pro.isVisible()) && (await pro.isDisabled()))
        check(`${vw} none: Choose Business is visibly disabled`, (await business.isVisible()) && (await business.isDisabled()))
        const proReason = page.getByText('Pro upgrade will be available soon. Payments are not set up yet.')
        check(`${vw} none: the Pro reason is shown`, await proReason.isVisible())
        check(`${vw} none: the Business reason is shown`, await page.getByText('Business upgrade will be available soon. Payments are not set up yet.').isVisible())
        // The reason is tied to its button for screen readers, and sits close to it on screen.
        const describedBy = await pro.getAttribute('aria-describedby')
        check(`${vw} none: the reason is linked to its button`, !!describedBy && (await page.locator(`#${describedBy}`).innerText()).includes('Pro upgrade will be available soon'))
        const b1 = await pro.boundingBox()
        const b2 = await proReason.boundingBox()
        check(`${vw} none: the reason sits right under its button`, !!b1 && !!b2 && b2.y >= b1.y && b2.y - (b1.y + b1.height) < 40, b1 && b2 ? `${Math.round(b2.y - (b1.y + b1.height))} px` : '')
        const packs = page.getByRole('button', { name: /^Buy for/ })
        check(`${vw} none: every AI pack button is disabled`, (await packs.count()) === 2 && (await packs.nth(0).isDisabled()) && (await packs.nth(1).isDisabled()))
        check(`${vw} none: the AI pack reason is shown`, (await page.getByText('AI packs will be available soon. Payments are not set up yet.', { exact: true }).count()) === 2)
        check(`${vw} none: the current plan says Your plan`, await page.getByRole('button', { name: 'Your plan' }).isDisabled())
        check(`${vw} none: nothing claims card or Stripe payments`, !(await page.locator('main').innerText()).includes('Stripe'))
        check(`${vw} none: no sideways scrolling`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      }
      check(`${vw} none: no script errors`, problems.length === 0, problems.join(' | '))
      await context.close()
    }

    // ---- Owner, Pro by transfer only: Pro is a working link, Business still says why not
    {
      const { page, context } = await signedIn(ownerEmail, 'password123', viewport, SCENARIOS.transfer)
      await page.goto(`${WEB}/admin/billing`)
      if (await appears(`${vw} transfer: billing page loads`, page.getByRole('region', { name: 'Pro plan' }))) {
        const pro = page.getByRole('region', { name: 'Pro plan' }).getByRole('link', { name: 'Upgrade to Pro' })
        check(`${vw} transfer: Pro offers Upgrade to Pro`, await pro.isVisible())
        check(`${vw} transfer: Business is disabled with its reason`, (await page.getByRole('button', { name: 'Choose Business' }).isDisabled()) && (await page.getByText('Business upgrade will be available soon.').isVisible()))
        await pro.click()
        await page.waitForURL('**/admin/upgrade')
        check(`${vw} transfer: Upgrade to Pro opens the transfer page`, page.url().endsWith('/admin/upgrade'))
      }
      await context.close()
    }

    // ---- Owner, card payments: the buttons are on, with no reason shown
    {
      const { page, context } = await signedIn(ownerEmail, 'password123', viewport, SCENARIOS.card)
      await page.goto(`${WEB}/admin/billing`)
      if (await appears(`${vw} card: billing page loads`, page.getByRole('region', { name: 'Pro plan' }))) {
        check(`${vw} card: Choose Pro is enabled`, await page.getByRole('button', { name: 'Choose Pro' }).isEnabled())
        check(`${vw} card: Choose Business is enabled`, await page.getByRole('button', { name: 'Choose Business' }).isEnabled())
        check(`${vw} card: AI packs are enabled`, await page.getByRole('button', { name: /^Buy for/ }).first().isEnabled())
        check(`${vw} card: no "available soon" reason is shown`, (await page.getByText('will be available soon').count()) === 0)
      }
      await context.close()
    }

    // ---- Manager and Cashier: told plainly that only the owner changes the plan
    for (const role of ['manager', 'cashier']) {
      const { page, context, problems } = await signedIn(`e2e-planbtn-${role}-${suffix}@example.com`, 'staff-pass-123', viewport, null)
      await page.goto(`${WEB}/admin/billing`)
      const said = page.getByText('Only the store owner can change the plan', { exact: false })
      if (await appears(`${vw} ${role}: the owner-only message`, said)) check(`${vw} ${role}: sees "Only the store owner can change the plan"`, true)
      check(`${vw} ${role}: no plan button to press`, (await page.getByRole('button', { name: /^Choose / }).count()) === 0)
      await page.goto(`${WEB}/admin/upgrade`)
      await page.waitForTimeout(1500)
      check(`${vw} ${role}: the upgrade page offers no payment to staff`, (await page.getByRole('button', { name: /reference code|Renew Pro/ }).count()) === 0)
      check(`${vw} ${role}: no script errors`, problems.length === 0, problems.join(' | '))
      await context.close()
    }
  }

  // ---- Landing page: honest payment line, and a signed-in owner goes to their plans
  {
    const anon = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
    const catalog = (await api('GET', '/plans')).json
    await anon.goto(`${WEB}/#pricing`)
    if (await appears('landing: prices load', anon.locator('#pricing').getByRole('link', { name: 'Choose Pro' }))) {
      const text = await anon.locator('#pricing').innerText()
      check('landing: names Stripe only when card payments are set up', text.includes('Stripe') === catalog.billingConfigured, `billingConfigured=${catalog.billingConfigured}`)
      check('landing: a visitor\'s Choose Pro goes to sign-up', (await anon.locator('#pricing').getByRole('link', { name: 'Choose Pro' }).getAttribute('href')) === '/register')
    }
    const { page, context } = await signedIn(ownerEmail, 'password123', { width: 390, height: 844 }, null)
    await page.goto(`${WEB}/#pricing`)
    // The session is restored in the background on public pages, so wait for the link to follow it.
    if (await appears('landing signed in: Choose Pro goes to the owner\'s own plans', page.locator('#pricing a[href="/admin/billing"]', { hasText: 'Choose Pro' }))) {
      check('landing signed in: Choose Pro goes to the owner\'s own plans', true)
      check('landing signed in: Free says Open your plans, not Start free', (await page.locator('#pricing').getByRole('link', { name: 'Open your plans' }).count()) === 1)
    }
    await context.close()
  }
} catch (err) {
  failures += 1
  console.log('FAIL  the journey stopped:', err.message)
} finally {
  await browser.close()
}
console.log(failures === 0 ? '\nAll plan button checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
