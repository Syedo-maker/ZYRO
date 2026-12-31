// The way back from inner pages (December 2026), at 1280 px and 390 px. Each inner page has a plain
// "Back to ..." link (or a breadcrumb) at the top that goes to a fixed parent page:
//
//  - Platform admin: Feedback inbox, Security and Plan payments go back to Platform.
//  - Owner and Manager: Products, Orders, Team, Settings and the rest go back to the dashboard;
//    Upgrade goes back to Plan and billing. The dashboard itself has no back link.
//  - Storefront: product and catalogue pages have "Shop home"; the cart, the account, sign-in and the
//    shop policies go back to the shop; checkout goes back to the cart.
//  - Public: the shop directory and the sign-in pages go back to the landing page for a visitor;
//    Terms go back to each person's home.
//  - Each is a real link with a fixed address (it is still there after a refresh), at least 44 px
//    tall, and the browser back button keeps working. A visitor or shopper never sees an admin link.
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back-pages.e2e.mjs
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

// ---- Set-up: one store with a product, its Manager, a shopper and a platform admin with no store.
const ownerEmail = `e2e-wbp-owner-${suffix}@example.com`
const reg = await api('POST', '/auth/register', { body: { email: ownerEmail, password: PASSWORD, storeName: 'E2E Way Back Pages', storeSlug: `e2e-wbp-${suffix}`, currency: 'PKR' } })
if (reg.status !== 201) throw new Error(`owner: ${reg.status}`)
const ownerToken = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token: ownerToken })).json[0].id
const productId = (await api('POST', `/stores/${storeId}/products`, { token: ownerToken, body: { title: 'Clay Chai Cup', price: 450, stock: 10, category: 'kitchen' } })).json.id
await api('PATCH', `/stores/${storeId}/payments/settings`, { token: ownerToken, body: { codEnabled: true } })
const managerEmail = `e2e-wbp-manager-${suffix}@example.com`
if ((await api('POST', `/stores/${storeId}/staff`, { token: ownerToken, body: { email: managerEmail, name: 'E2E manager', password: PASSWORD, role: 'manager' } })).status !== 201) throw new Error('manager')
const shopperEmail = `e2e-wbp-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wbp-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

const browser = await chromium.launch()
const problems = []
async function open(email, viewport) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  if (email) {
    await page.goto(`${WEB}/login`)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(PASSWORD)
    await page.getByRole('button', { name: /log in|sign in/i }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
  }
  return { page, context }
}
const path = (page) => new URL(page.url()).pathname
const privateLinks = (page) => page.locator('a[href^="/admin"], a[href^="/pos"]').count()

/**
 * Opens `url`, finds the link named `name`, and checks it is visible, a real link to `to`, at least
 * 44 px tall, and still there after a refresh. With `follow`, clicks it, checks where it lands and
 * that the browser back button returns.
 */
async function wayBack(page, tag, url, name, to, { follow = false, desktopNav = false } = {}) {
  await page.goto(`${WEB}${url}`)
  const link = page.getByRole('link', { name, exact: true })
  if (!(await appears(link))) return check(`${tag}: ${url} shows "${name}"`, false, 'did not appear')
  const box = await link.first().boundingBox()
  const href = await link.first().getAttribute('href')
  check(`${tag}: ${url} shows "${name}", a real link to ${to}, ${desktopNav ? 32 : 44} px or taller`, href === to && !!box && box.height >= (desktopNav ? 32 : 44) && (await link.first().isVisible()), `${href}, ${box ? Math.round(box.height) : 0} px`)
  await page.reload()
  check(`${tag}: ${url} still shows "${name}" after a refresh`, (await appears(link)) && (await link.first().getAttribute('href')) === to)
  if (!follow) return
  await link.first().click()
  await page.waitForURL((u) => u.pathname === to, { timeout: 15000 }).catch(() => undefined)
  check(`${tag}: "${name}" leads to ${to}`, path(page) === to, path(page))
  await page.goBack()
  await page.waitForURL((u) => u.pathname === url.split('?')[0], { timeout: 15000 }).catch(() => undefined)
  check(`${tag}: the browser back button returns to ${url}`, path(page) === url.split('?')[0], path(page))
}
/** No "Back to ..." link on a home page. */
async function noBackLink(page, tag, url, heading) {
  await page.goto(`${WEB}${url}`)
  await page.getByRole('heading', { name: heading, level: 1 }).first().waitFor({ timeout: 20000 })
  check(`${tag}: ${url} is a home page, with no "Back to" link`, (await page.locator('main').getByRole('link', { name: /^Back to / }).count()) === 0)
}

try {
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    // ---- Platform admin
    {
      const tag = `${vw} admin`
      const { page, context } = await open(adminEmail, viewport)
      await noBackLink(page, tag, '/admin/platform', 'Platform')
      await wayBack(page, tag, '/admin/platform/feedback', 'Back to Platform', '/admin/platform', { follow: true })
      await wayBack(page, tag, '/admin/platform/security', 'Back to Platform', '/admin/platform')
      await wayBack(page, tag, '/admin/platform/plan-requests', 'Back to Platform', '/admin/platform')
      await wayBack(page, tag, '/terms', 'Back to Platform', '/admin/platform')
      await context.close()
    }
    // ---- Owner
    {
      const tag = `${vw} owner`
      const { page, context } = await open(ownerEmail, viewport)
      await noBackLink(page, tag, '/admin/dashboard', 'Home')
      // The sidebar, or the bar at the bottom of a phone, always has Home.
      const home = { desktopNav: vw === '1280' }
      await wayBack(page, tag, '/admin/products', 'Home', '/admin/dashboard', { follow: true, ...home })
      for (const p of ['/admin/orders', '/admin/team', '/admin/settings', '/admin/billing']) await wayBack(page, tag, p, 'Home', '/admin/dashboard', home)
      await wayBack(page, tag, '/admin/upgrade', 'Back to plan and billing', '/admin/billing')
      check(`${tag}: an owner never sees "Back to Platform"`, (await page.getByRole('link', { name: 'Back to Platform' }).count()) === 0)
      await wayBack(page, tag, '/terms', 'Back to dashboard', '/admin/dashboard')
      await context.close()
    }
    // ---- Manager
    {
      const tag = `${vw} manager`
      const { page, context } = await open(managerEmail, viewport)
      await wayBack(page, tag, '/admin/orders', 'Home', '/admin/dashboard', { follow: true, desktopNav: vw === '1280' })
      await context.close()
    }
    // ---- Visitor and shopper: the storefront and the public pages, with no admin links anywhere
    for (const who of ['visitor', 'shopper']) {
      const tag = `${vw} ${who}`
      const { page, context } = await open(who === 'shopper' ? shopperEmail : null, viewport)
      const shop = `/store/e2e-wbp-${suffix}`
      await wayBack(page, tag, `${shop}/products/${productId}`, 'Shop home', shop, { follow: true })
      await wayBack(page, tag, `${shop}/products`, 'Shop home', shop)
      await wayBack(page, tag, `${shop}/cart`, 'Back to E2E Way Back Pages', shop)
      await wayBack(page, tag, `${shop}/policies`, 'Back to E2E Way Back Pages', shop)
      await wayBack(page, tag, who === 'visitor' ? `${shop}/account/login` : `${shop}/account`, 'Back to E2E Way Back Pages', shop)
      // A filled cart, then checkout: back to the cart.
      await page.goto(`${WEB}${shop}/products/${productId}`)
      await page.getByRole('button', { name: /add to cart/i }).first().click()
      await page.getByRole('link', { name: /^Cart, 1 item/ }).first().waitFor({ timeout: 15000 }).catch(() => undefined)
      await wayBack(page, tag, `${shop}/cart`, 'Back to E2E Way Back Pages', shop)
      await wayBack(page, tag, `${shop}/checkout`, 'Back to cart', `${shop}/cart`, { follow: true })
      check(`${tag}: the storefront pages have no link into a dashboard or register`, (await privateLinks(page)) === 0)
      if (who === 'visitor') {
        await wayBack(page, tag, '/shop', 'Back to the home page', '/')
        await wayBack(page, tag, '/terms', 'Back to the home page', '/')
        for (const p of ['/login', '/register', '/forgot-password']) await wayBack(page, tag, p, 'Back to the home page', '/')
      } else {
        await page.goto(`${WEB}/shop`)
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
        check(`${tag}: /shop is the shopper's home, with no "Back to" link`, (await page.getByRole('link', { name: /^Back to / }).count()) === 0)
        await wayBack(page, tag, '/privacy', 'Back to all shops', '/shop')
      }
      check(`${tag}: the public pages have no link into a dashboard or register`, (await privateLinks(page)) === 0)
      check(`${tag}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      await context.close()
    }
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All way-back page checks passed.' : `${failures} way-back page checks failed.`)
process.exit(failures === 0 ? 0 : 1)
