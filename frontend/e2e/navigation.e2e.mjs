// Dashboard navigation (Prompt 9, Issue 3): a way home from everywhere, and never into another store.
//
//  - The owner of store A sees "Back to dashboard" on A's storefront, cart and checkout, and not on
//    store B. A visitor and the owner of B never see it on A. The browser back button works.
//  - The ZYRO logo goes to each role's home: owner and Manager to the dashboard, Cashier to the
//    register. The account name opens a menu with Dashboard, the store, Settings (owner) and Sign out.
//  - /login and /register send a signed-in owner to the dashboard. Landing shows "Go to dashboard".
//  - At 390 px the dashboard header is one row and has no sideways scroll.
//
// Setup: the usual e2e server and Vite (or the spare ports), then:
//   WEB=http://localhost:5180 node e2e/navigation.e2e.mjs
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
async function shop(tag) {
  const email = `e2e-nav-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: 'password123', storeName: `E2E Nav ${tag.toUpperCase()} Co.`, storeSlug: `e2e-nav-${tag}-${suffix}`, currency: 'PKR' } })
  const token = reg.json.accessToken
  const { id: storeId, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${storeId}/products`, { token, body: { title: 'Clay Chai Cup', price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${storeId}/payments/settings`, { token, body: { codEnabled: true } })
  return { email, token, storeId, slug, product }
}

const A = await shop('a')
const B = await shop('b')
for (const role of ['manager', 'cashier']) {
  const r = await api('POST', `/stores/${A.storeId}/staff`, { token: A.token, body: { email: `e2e-nav-${role}-${suffix}@example.com`, name: `E2E ${role}`, password: 'staff-pass-123', role } })
  if (r.status !== 201) check(`setup: the ${role} account is created`, false, String(r.status))
}

const browser = await chromium.launch()
async function signedIn(email, password, viewport = { width: 1280, height: 900 }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: /log in|sign in/i }).click()
  await page.waitForURL(/\/(admin|pos)/, { timeout: 20000 })
  return { page, problems }
}
const backBar = (page) => page.getByRole('region', { name: 'Your store' }).getByRole('link', { name: /Back to (dashboard|the register)/ })

try {
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const { page, problems } = await signedIn(A.email, 'password123', viewport)
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: logging in lands the owner on the dashboard`, new URL(page.url()).pathname === '/admin/dashboard', new URL(page.url()).pathname)

    // ---- The logo goes to the owner's dashboard
    await page.goto(`${WEB}/admin/products`)
    if (vw === '390') await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('link', { name: 'ZYRO, go to your home page' }).click()
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: the ZYRO logo goes to the owner's dashboard`, page.url().endsWith('/admin/dashboard'), page.url())

    // ---- One-row header on a phone, no sideways scroll
    const header = await page.locator('header').first().boundingBox()
    check(`${vw}: the dashboard header is compact`, !!header && header.height <= 76, header ? `${Math.round(header.height)} px` : '')
    check(`${vw}: no sideways scrolling in the dashboard`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))

    // ---- Account menu
    const menuButton = page.getByRole('button', { name: /^Account menu for / })
    await menuButton.click()
    check(`${vw}: the account menu opens`, (await menuButton.getAttribute('aria-expanded')) === 'true')
    const panel = page.locator(`[id="${await menuButton.getAttribute('aria-controls')}"]`)
    check(`${vw}: the menu offers Browse shops`, (await panel.getByRole('link', { name: 'Browse shops', exact: true }).count()) === 1)
    // In the dashboard these are in the sidebar already; the menu does not repeat them.
    for (const name of ['Dashboard', 'Settings', `View E2E Nav A Co.`]) check(`${vw}: the menu does not repeat ${name}`, (await panel.getByRole('link', { name, exact: true }).count()) === 0)
    check(`${vw}: the menu offers Sign out`, (await panel.getByRole('button', { name: 'Sign out' }).count()) === 1)
    check(`${vw}: the menu never lists another owner's store`, (await page.getByText('E2E Nav B Co.').count()) === 0)
    await page.keyboard.press('Escape')
    check(`${vw}: Escape closes the menu and returns focus`, (await menuButton.getAttribute('aria-expanded')) === 'false' && (await menuButton.evaluate((el) => el === document.activeElement)))

    // ---- While a page's code is still loading, the header and the account menu stay put.
    //      The dashboard page's code is held back until the menu has been opened, so this does not
    //      depend on how fast the page loads (only the page area may wait, not the whole layout).
    let held = 0
    let releasePage = () => {}
    const pageGate = new Promise((resolve) => { releasePage = resolve })
    await page.route(/\/HomePage[.-][^/]*(js|tsx)/, async (route) => {
      held += 1
      await pageGate
      await route.continue()
    })
    await page.goto(`${WEB}/admin/dashboard`)
    const shellUp = await appears(`${vw}: header while the page loads`, menuButton, 10000)
    check(`${vw}: the header shows while the page's code is still loading`, shellUp && held >= 1, `held ${held}`)
    if (shellUp) await menuButton.click()
    releasePage()
    await page.getByRole('heading', { name: 'Home', level: 1 }).waitFor({ timeout: 15000 }).catch(() => undefined)
    check(`${vw}: the account menu stays open once the page has loaded`, (await menuButton.getAttribute('aria-expanded').catch(() => null)) === 'true')
    await page.keyboard.press('Escape')
    await page.unrouteAll({ behavior: 'wait' })

    // ---- Open register opens in the same tab too (the register has its own way back)
    const registerLinks = page.locator(`a[href="/pos/${A.storeId}"]`)
    const registerTargets = await registerLinks.evaluateAll((links) => links.map((a) => a.getAttribute('target')))
    check(`${vw}: Open register stays in the same tab`, registerTargets.length >= 1 && registerTargets.every((t) => t === null), JSON.stringify(registerTargets))

    // ---- View storefront opens in the same tab, with the way back
    if (vw === '1280') {
      await page.getByRole('link', { name: 'View storefront' }).click()
    } else {
      await page.getByRole('button', { name: 'Open menu' }).click()
      await page.locator('#admin-sidebar').getByRole('link', { name: 'View storefront' }).click()
    }
    await page.waitForURL(`**/store/${A.slug}`, { timeout: 15000 })
    check(`${vw}: View storefront opens in the same tab`, page.url().endsWith(`/store/${A.slug}`))
    if (await appears(`${vw}: Back to dashboard on the owner's own store`, backBar(page))) check(`${vw}: Back to dashboard on the owner's own store`, true)
    await page.goto(`${WEB}/store/${A.storeId}/cart`)
    check(`${vw}: Back to dashboard on the cart`, await appears(`${vw}: Back to dashboard on the cart (bar)`, backBar(page)))
    await page.goto(`${WEB}/store/${A.storeId}/products/${A.product}`)
    await page.getByRole('button', { name: /add to cart/i }).first().click()
    await page.waitForTimeout(400)
    await page.goto(`${WEB}/store/${A.storeId}/checkout`)
    check(`${vw}: Back to dashboard on the checkout`, await appears(`${vw}: Back to dashboard on the checkout (bar)`, backBar(page)))
    await backBar(page).first().click()
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: Back to dashboard leads to the dashboard`, page.url().endsWith('/admin/dashboard'), page.url())
    await page.goBack()
    await page.waitForURL(`**/store/${A.slug}/checkout`, { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: the browser back button returns to the store`, page.url().endsWith(`/store/${A.slug}/checkout`), page.url())

    // ---- On the owner's own store the account name opens the menu, not the shopper sign-in
    await page.getByRole('button', { name: /^Account menu for / }).click()
    for (const name of ['Dashboard', 'Settings', `View E2E Nav A Co.`]) check(`${vw}: on the store, the menu offers ${name}`, (await page.getByRole('link', { name, exact: true }).count()) === 1)
    await page.keyboard.press('Escape')
    check(`${vw}: on their own store, the owner's name opens the account menu`, (await page.getByRole('button', { name: /^Account menu for / }).count()) === 1)
    check(`${vw}: no shopper "Sign in" prompt for the owner on their store`, (await page.getByRole('link', { name: 'Sign in', exact: true }).count()) === 0)

    // ---- Tenant isolation: another owner's store shows no way into any dashboard
    await page.goto(`${WEB}/store/${B.storeId}`)
    await page.getByRole('heading').first().waitFor()
    await page.waitForTimeout(800)
    check(`${vw}: no Back to dashboard on another owner's store`, (await page.getByRole('region', { name: 'Your store' }).count()) === 0)
    check(`${vw}: no account menu on another owner's store`, (await page.getByRole('button', { name: /^Account menu for / }).count()) === 0)

    // ---- Signed-in owner opening /login and /register
    await page.goto(`${WEB}/login`)
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: /login sends a signed-in owner to the dashboard`, page.url().endsWith('/admin/dashboard'), page.url())
    await page.goto(`${WEB}/register`)
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: /register sends a signed-in owner to the dashboard`, page.url().endsWith('/admin/dashboard'), page.url())

    // ---- Landing and /shop when signed in
    await page.goto(`${WEB}/`)
    if (vw === '390') await page.getByRole('button', { name: 'Open menu' }).click()
    check(`${vw}: landing shows Go to dashboard`, await appears(`${vw}: landing Go to dashboard`, page.getByRole('link', { name: 'Go to dashboard' }).locator('visible=true')))
    await page.goto(`${WEB}/shop`)
    check(`${vw}: /shop offers the account menu`, await appears(`${vw}: /shop account menu`, page.getByRole('button', { name: /^Account menu for / })))
    check(`${vw}: /shop does not ask an owner to open a store again`, (await page.getByRole('link', { name: 'Open your own store' }).count()) === 0)
    // The empty state too (no shops listed), which has its own "Open your own store" for visitors.
    await page.route(/\/api\/v1\/stores(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stores: [], total: 0, limit: 24, offset: 0 }) }))
    await page.goto(`${WEB}/shop`)
    const emptyShown = await appears(`${vw}: /shop empty state`, page.getByRole('heading', { name: 'No stores are listed yet' }))
    await page.getByRole('button', { name: /^Account menu for / }).waitFor({ timeout: 10000 }).catch(() => undefined)
    check(`${vw}: an empty /shop does not ask an owner to open a store`, emptyShown && (await page.getByRole('link', { name: 'Open your own store' }).count()) === 0)
    await page.unrouteAll({ behavior: 'wait' })
    await page.goto(`${WEB}/shop`)
    await page.getByRole('link', { name: 'ZYRO, go to your home page' }).click()
    await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: the ZYRO logo on /shop goes to the dashboard`, page.url().endsWith('/admin/dashboard'), page.url())

    // ---- Sign out from the menu, opened straight away: the menu must stay open while the page loads.
    // The URL changes before the dashboard shell replaces /shop (the router keeps the old page on
    // screen while the lazy layout loads), so wait for the shell, not the page inside it.
    await page.locator('aside button[aria-label="Close menu"]').waitFor({ state: 'attached', timeout: 15000 }).catch(() => undefined)
    await page.getByRole('button', { name: /^Account menu for / }).click()
    const signedOut = await page.getByRole('button', { name: 'Sign out' }).click({ timeout: 10000 }).then(() => true, () => false)
    check(`${vw}: the account menu stays open and offers Sign out`, signedOut)
    await page.waitForURL('**/login', { timeout: 15000 }).catch(() => undefined)
    check(`${vw}: Sign out from the dashboard returns to the login page`, page.url().endsWith('/login'), page.url())
    check(`${vw}: owner pages had no script errors`, problems.length === 0, problems.join(' | '))
    await page.context().close()
  }

  // ---- A visitor on store A: no bar, the shopper sign-in as before, and no double full stop
  {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
    await page.goto(`${WEB}/store/${A.storeId}`)
    await page.getByRole('heading').first().waitFor()
    await page.waitForTimeout(800)
    check('visitor: no Back to dashboard', (await page.getByRole('region', { name: 'Your store' }).count()) === 0)
    check('visitor: the shopper Sign in link is still there', (await page.getByRole('link', { name: 'Sign in', exact: true }).count()) === 1)
    await page.goto(`${WEB}/store/${A.storeId}/account/login`)
    check('visitor: "Welcome back to E2E Nav A Co." has one full stop', await appears('visitor: welcome line', page.getByText('Welcome back to E2E Nav A Co.', { exact: true })))
    await page.goto(`${WEB}/`)
    check('visitor: landing still shows Log in', (await page.getByRole('link', { name: 'Log in' }).count()) >= 1)
    await page.context().close()

    // On a phone the storefront header's links are easy to tap: the shop name and each category, 44px tall.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
    await phone.goto(`${WEB}/store/${A.storeId}`)
    const categories = phone.getByRole('navigation', { name: 'Categories' }).getByRole('link')
    await categories.first().waitFor({ timeout: 15000 }).catch(() => undefined)
    const heights = await categories.evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().height)))
    check('390: every category link is at least 44px tall', heights.length >= 2 && heights.every((h) => h >= 44), JSON.stringify(heights))
    const nameBox = await phone.getByRole('banner').getByRole('link', { name: 'E2E Nav A Co.' }).first().boundingBox().catch(() => null)
    check('390: the shop name link is at least 44px tall', !!nameBox && nameBox.height >= 43.5, nameBox ? `${Math.round(nameBox.height)}px` : 'missing')
    await phone.context().close()
  }

  // ---- The owner of B never sees a way into A's dashboard
  {
    const { page } = await signedIn(B.email, 'password123')
    await page.goto(`${WEB}/store/${A.storeId}`)
    await page.getByRole('heading').first().waitFor()
    await page.waitForTimeout(800)
    check("owner of B: no Back to dashboard on A's store", (await page.getByRole('region', { name: 'Your store' }).count()) === 0)
    await page.goto(`${WEB}/admin/dashboard`)
    await page.waitForTimeout(1500)
    check("owner of B: the dashboard shows B, not A", (await page.getByText('E2E Nav B Co.').count()) >= 1 && (await page.getByText('E2E Nav A Co.').count()) === 0)
    // A remembered store id from someone else on this browser is ignored: still B.
    await page.evaluate((id) => localStorage.setItem('zyro.activeStore', id), A.storeId)
    await page.reload()
    await page.waitForTimeout(1500)
    check("owner of B: a planted store id for A is ignored", (await page.getByText('E2E Nav A Co.').count()) === 0)
    await page.context().close()
  }

  // ---- Manager and Cashier homes
  for (const [role, home] of [['manager', '/admin/dashboard'], ['cashier', `/pos/${A.storeId}`]]) {
    const { page } = await signedIn(`e2e-nav-${role}-${suffix}@example.com`, 'staff-pass-123')
    // Logging in: a Cashier starts at the register, a Manager where everyone with a dashboard starts.
    const landing = role === 'cashier' ? `/pos/${A.storeId}` : '/admin/dashboard'
    await page.waitForURL(`**${landing}`, { timeout: 15000 }).catch(() => undefined)
    check(`${role}: logging in lands on ${role === 'cashier' ? 'the register' : 'the dashboard'}`, new URL(page.url()).pathname === landing, new URL(page.url()).pathname)

    // The register opens in the same tab; whoever also runs the dashboard gets a way back to it.
    await page.goto(`${WEB}/pos/${A.storeId}`)
    await page.getByRole('navigation', { name: 'Register sections' }).waitFor({ timeout: 20000 }).catch(() => undefined)
    const registerBack = page.getByRole('link', { name: 'Back to dashboard' })
    if (role === 'cashier') {
      check('cashier: the register has no Back to dashboard (it is their home)', (await registerBack.count()) === 0)
    } else {
      check('manager: the register offers Back to dashboard', await appears('manager: register way back', registerBack, 10000))
      await registerBack.click().catch(() => undefined)
      await page.waitForURL('**/admin/dashboard', { timeout: 15000 }).catch(() => undefined)
      check('manager: Back to dashboard leads to the dashboard', page.url().endsWith('/admin/dashboard'), page.url())
    }
    await page.goto(`${WEB}/admin/orders`)
    await page.getByRole('link', { name: 'ZYRO, go to your home page' }).click()
    await page.waitForURL(`**${home}`, { timeout: 15000 }).catch(() => undefined)
    check(`${role}: the ZYRO logo goes to their home (${home})`, page.url().endsWith(home), page.url())
    await page.goto(`${WEB}/store/${A.storeId}`)
    const bar = backBar(page)
    if (await appears(`${role}: sees the way back on the store they work at`, bar)) {
      check(`${role}: the way back says where it goes`, (await bar.first().innerText()) === (role === 'cashier' ? 'Back to the register' : 'Back to dashboard'))
    }
    await page.goto(`${WEB}/admin/products`)
    const staffMenu = page.getByRole('button', { name: /^Account menu for / })
    await staffMenu.click()
    const staffPanel = page.locator(`[id="${await staffMenu.getAttribute('aria-controls')}"]`)
    check(`${role}: no Settings in the menu`, (await staffPanel.getByRole('link', { name: 'Settings', exact: true }).count()) === 0)
    await page.context().close()
  }
} catch (err) {
  failures += 1
  console.log('FAIL  the journey stopped:', err.message)
} finally {
  await browser.close()
}
console.log(failures === 0 ? '\nAll navigation checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
