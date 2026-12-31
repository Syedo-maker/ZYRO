// The way back: one rule, "if the header already takes you there, there is no back button"
// (documentation/Front_End_Plan.md). Each role, at 1280 px and 390 px:
//
//  - ZYRO's own pages: the logo goes to the person's home, and there is no back button.
//  - A shop: the thin ZYRO bar offers "Browse shops" to everyone, and to someone who works on ZYRO the way
//    to their own home ("Back to dashboard", "Back to the register" or "Back to Platform"), on their own
//    shop and on anybody else's. A visitor and a shopper never see a link into /admin or /pos.
//  - In a shop the shop's name leads home, so the list, the cart, the policies and the log-in page have no
//    back button. Checkout goes back to the cart, and a product goes back to the search it was opened
//    from, with the search kept; a product opened from a link has none.
//  - Every way back is a real link, at least 44 px tall. A very long shop name never pushes a page sideways.
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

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
async function appears(locator, timeout = 15000) {
  try {
    await locator.first().waitFor({ timeout })
    return true
  } catch {
    return false
  }
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const e2e = (path, body) => fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())

// ---- Set-up: one store with a product, its Manager and Cashier, a shopper and a platform admin with no store.
const ownerEmail = `e2e-wb-owner-${suffix}@example.com`
const reg = await api('POST', '/auth/register', { body: { email: ownerEmail, password: PASSWORD, storeName: 'E2E Way Back Co', storeSlug: `e2e-wb-${suffix}`, currency: 'PKR' } })
if (reg.status !== 201) throw new Error(`owner: ${reg.status}`)
const ownerToken = reg.json.accessToken
const { id: storeId, slug } = (await api('GET', '/users/me/stores', { token: ownerToken })).json[0]
const productId = (await api('POST', `/stores/${storeId}/products`, { token: ownerToken, body: { title: 'Clay Chai Cup', price: 450, stock: 10, category: 'kitchen' } })).json.id
await api('PATCH', `/stores/${storeId}/payments/settings`, { token: ownerToken, body: { codEnabled: true } })
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-wb-${role}-${suffix}@example.com`
  const r = await api('POST', `/stores/${storeId}/staff`, { token: ownerToken, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })
  if (r.status !== 201) throw new Error(`${role}: ${r.status}`)
}
const shopperEmail = `e2e-wb-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wb-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

// Somebody else's shop, with the longest kind of name.
const LONG = 'E2E The Very Long Winded Handmade Pottery And Kitchenware Company Of Old Lahore'
const other = await api('POST', '/auth/register', { body: { email: `e2e-wb-other-${suffix}@example.com`, password: PASSWORD, storeName: LONG, storeSlug: `e2e-wb-other-${suffix}`, currency: 'PKR' } })
if (other.status !== 201) throw new Error(`other: ${other.status}`)
await api('POST', `/stores/${(await api('GET', '/users/me/stores', { token: other.json.accessToken })).json[0].id}/products`, { token: other.json.accessToken, body: { title: 'Blue Vase', price: 900, stock: 5, category: 'decor' } })

const ROLES = {
  admin: { email: adminEmail, home: '/admin/platform', back: 'Back to Platform' },
  owner: { email: ownerEmail, home: '/admin/dashboard', back: 'Back to dashboard' },
  manager: { email: staff.manager, home: '/admin/dashboard', back: 'Back to dashboard' },
  cashier: { email: staff.cashier, home: `/pos/${storeId}`, back: 'Back to the register' },
  shopper: { email: shopperEmail, home: '/shop', back: null },
  visitor: { email: null, home: '/', back: null },
}

const browser = await chromium.launch()
const problems = []
const path = (page) => new URL(page.url()).pathname
const zyroBar = (page) => page.getByRole('navigation', { name: 'ZYRO', exact: true })
const backButtons = (page) => page.locator('main').getByRole('link', { name: /^Back to / })
const privateLinks = (page) => page.locator('a[href^="/admin"], a[href^="/pos"]').count()
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const ready = (page) => page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 })
/** A real link to `to`, 44 px or taller. */
async function realLink(label, link, to) {
  if (!(await appears(link))) return check(label, false, 'did not appear')
  const box = await link.first().boundingBox()
  const href = await link.first().getAttribute('href')
  check(label, href === to && !!box && box.height >= 44, `${href}, ${box ? Math.round(box.height) : 0} px`)
}

async function signIn(page, email) {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.locator('form button[type=submit]').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
}

async function run(role) {
  const r = ROLES[role]
  const shop = `/store/${slug}`
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(`${role}: ${e.message}`))
  if (r.email) await signIn(page, r.email)
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport)
    const tag = `${vw} ${role}`

    // ---- ZYRO's own pages: the logo is the way home, and there is no back button
    for (const p of ['/shop', '/terms', '/contact', ...(role === 'visitor' ? ['/login', '/register', '/forgot-password'] : [])]) {
      await page.goto(`${WEB}${p}`)
      await ready(page)
      await realLink(`${tag}: on ${p} the ZYRO logo goes to ${r.home}`, page.getByRole('banner').getByRole('link', { name: role === 'visitor' ? 'ZYRO home' : 'ZYRO, go to your home page' }), r.home)
      check(`${tag}: ${p} has no back button`, (await backButtons(page).count()) === 0)
      if (!r.back) check(`${tag}: ${p} has no link into a dashboard or register`, (await privateLinks(page)) === 0)
      check(`${tag}: ${p} has no sideways scroll`, await noSideways(page))
    }

    // ---- The account menu: the platform admin's own pages, and nothing private for a shopper
    if (role !== 'visitor') {
      const button = page.getByRole('button', { name: /^Account menu for / })
      await appears(button)
      await button.click()
      const panel = page.locator(`[id="${await button.getAttribute('aria-controls')}"]`)
      const names = await panel.getByRole('link').allInnerTexts()
      const platform = ['Platform', 'Feedback inbox', 'Security']
      check(`${tag}: the menu ${role === 'admin' ? 'offers' : 'has no'} platform pages`, role === 'admin' ? platform.every((n) => names.includes(n)) : !names.some((n) => platform.includes(n)), names.join(', '))
      if (role === 'shopper') check(`${tag}: the menu has no dashboard, register or settings`, !names.some((n) => /Dashboard|Register|Settings/.test(n)), names.join(', '))
      await page.keyboard.press('Escape')
    }

    // ---- A shop, the person's own (or where they work) and somebody else's: the ZYRO bar
    for (const [which, address] of [['this shop', shop], ['another shop', `/store/e2e-wb-other-${suffix}`]]) {
      await page.goto(`${WEB}${address}`)
      await ready(page)
      await realLink(`${tag}: ${which} offers "Browse shops"`, zyroBar(page).getByRole('link', { name: 'Browse shops' }), '/shop')
      if (r.back) await realLink(`${tag}: ${which} offers "${r.back}"`, zyroBar(page).getByRole('link', { name: r.back }), r.home)
      else {
        await page.waitForTimeout(400)
        check(`${tag}: ${which} has no way into a dashboard or register`, (await privateLinks(page)) === 0 && (await zyroBar(page).getByRole('link', { name: /^Back to / }).count()) === 0)
      }
      check(`${tag}: ${which} has no sideways scroll`, await noSideways(page))
    }
    if (r.back) {
      await zyroBar(page).getByRole('link', { name: r.back }).click()
      await page.waitForURL((u) => u.pathname === r.home, { timeout: 15000 }).catch(() => undefined)
      check(`${tag}: "${r.back}" leads to ${r.home}`, path(page) === r.home, path(page))
    }

    // ---- Inside a shop: a back button only where the header does not lead there
    for (const p of ['/products', '/cart', '/policies', role === 'visitor' ? '/account/login' : null, `/products/${productId}`]) {
      if (!p) continue
      await page.goto(`${WEB}${shop}${p}`)
      await ready(page)
      check(`${tag}: ${p.replace(productId, '(a product opened from a link)')} has no back button`, (await backButtons(page).count()) === 0)
      await realLink(`${tag}: ${p.replace(productId, '(product)')}: the shop's name leads to its home`, page.getByRole('banner').getByRole('link', { name: 'E2E Way Back Co' }), shop)
    }
    await page.goto(`${WEB}${shop}/products?q=chai`)
    await page.locator('main li h3').first().click()
    await page.waitForURL((u) => u.pathname.endsWith(`/products/${productId}`), { timeout: 15000 }).catch(() => undefined)
    await realLink(`${tag}: a product opened from a search goes back to that search`, backButtons(page), `${shop}/products?q=chai`)
    await backButtons(page).first().click()
    await page.waitForURL((u) => u.search === '?q=chai', { timeout: 15000 }).catch(() => undefined)
    check(`${tag}: and the search is as it was`, path(page) === `${shop}/products` && (await appears(page.locator('main li h3'))))

    await page.goto(`${WEB}${shop}/products/${productId}`)
    await page.getByRole('button', { name: /add to cart/i }).first().click()
    await appears(page.getByRole('link', { name: /^Cart, [1-9]/ }))
    await page.goto(`${WEB}${shop}/checkout`)
    await realLink(`${tag}: checkout goes back to the cart`, page.getByRole('link', { name: 'Back to cart' }), `${shop}/cart`)
    check(`${tag}: checkout has no sideways scroll`, await noSideways(page))
  }

  // ---- The register: the logo goes to the person's home
  if (role === 'cashier' || role === 'manager') {
    await page.goto(`${WEB}/pos/${storeId}`)
    await realLink(`${role}: in the register the logo goes to ${r.home}`, page.getByRole('link', { name: 'ZYRO, go to your home page' }), r.home)
  }
  await context.close()
}

try {
  // Every role in its own window, three at a time.
  const queue = Object.keys(ROLES)
  await Promise.all([1, 2, 3].map(async () => {
    for (let role = queue.shift(); role; role = queue.shift()) await run(role)
  }))
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} catch (err) {
  check('the journey ran to its end', false, err.message)
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All way-back checks passed.' : `${failures} way-back checks failed.`)
process.exit(failures === 0 ? 0 : 1)
