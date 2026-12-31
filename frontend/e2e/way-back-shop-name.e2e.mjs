// Back to the shop by name (December 2026): every inner page of a shop whose parent is the shop's home
// (product, catalogue, cart, policies, the shopper's account, sign-in and sign-up) shows one plain
// link, "Back to <shop name>", to that shop's home. The same link for every role: platform admin,
// owner, Manager, Cashier, shopper and visitor, on someone else's shop and on the owner's own shop.
// It is a real link with a fixed address, at least 44 px tall, works from the keyboard, and a long
// shop name wraps instead of pushing the page sideways. Checkout keeps "Back to cart". At 1280 px
// and 390 px.
//
// Each role signs in once and the same window is resized, so no account is signed in twice at the
// same time (see the known sign-in refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back-shop-name.e2e.mjs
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

async function store(tag, name) {
  const email = `e2e-wbn-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-wbn-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag}`, price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${id}/payments/settings`, { token, body: { codEnabled: true } })
  return { email, token, id, slug, product, name }
}

// ---- Set-up: store A (short name) with its Manager and Cashier; store B with a long name (90
// characters), so the link must wrap on a phone; a shopper; a platform admin.
const A = await store('a', 'E2E Own Shop')
const B = await store('b', 'E2E Lahore Clay and Chai Pottery Workshop for Handmade Tea Cups, Saucers and Serving Bowls')
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-wbn-${role}-${suffix}@example.com`
  const r = await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })
  if (r.status !== 201) throw new Error(`${role}: ${r.status}`)
}
const shopperEmail = `e2e-wbn-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wbn-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

const ROLES = {
  admin: adminEmail,
  owner: A.email,
  manager: staff.manager,
  cashier: staff.cashier,
  shopper: shopperEmail,
  visitor: null,
}
/** The inner pages of a shop whose parent is the shop's home, for this role. */
function innerPages(shop, role) {
  const base = `/store/${shop.id}`
  const pages = [`${base}/products/${shop.product}`, `${base}/products?category=kitchen`, `${base}/products`, `${base}/cart`, `${base}/policies`]
  if (role === 'shopper') pages.push(`${base}/account`)
  if (role === 'visitor') pages.push(`${base}/account/login`, `${base}/account/register`)
  return pages
}

const browser = await chromium.launch()
const problems = []
const VIEWPORTS = [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]
const path = (page) => new URL(page.url()).pathname
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const backTo = (page, shop) => page.getByRole('link', { name: `Back to ${shop.name}`, exact: true })

/** Checks the "Back to <shop name>" link on one page: there, a real link home, tall, and in view. */
async function checkPage(page, tag, url, shop) {
  await page.goto(`${WEB}${url}`)
  const link = backTo(page, shop)
  if (!(await appears(link))) return check(`${tag}: ${url} shows "Back to ${shop.name}"`, false, 'did not appear')
  const box = await link.first().boundingBox()
  const href = await link.first().getAttribute('href')
  check(
    `${tag}: ${url} shows "Back to <shop name>", a real link to the shop home, 44 px or taller`,
    href === `/store/${shop.slug}` && !!box && box.height >= 44 && (await link.first().isVisible()),
    `${href}, ${box ? Math.round(box.height) : 0} px`,
  )
  check(`${tag}: ${url} has exactly one "Back to <shop name>" link`, (await link.count()) === 1, String(await link.count()))
  check(`${tag}: ${url} no longer says "Back to the shop"`, (await page.getByRole('link', { name: 'Back to the shop', exact: true }).count()) === 0)
  check(`${tag}: ${url} has no sideways scroll`, await noOverflow(page))
}

try {
  for (const [role, email] of Object.entries(ROLES)) {
    const context = await browser.newContext({ viewport: VIEWPORTS[0][1] })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    if (email) {
      await page.goto(`${WEB}/login`)
      await page.getByLabel('Email').fill(email)
      await page.getByLabel('Password').fill(PASSWORD)
      await page.getByRole('button', { name: /log in|sign in/i }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
    }
    // A filled cart in store B, so its cart page shows the full cart.
    await page.goto(`${WEB}/store/${B.id}/products/${B.product}`)
    await page.getByRole('button', { name: /add to cart/i }).first().click()
    await page.getByRole('link', { name: /^Cart, 1 item/ }).first().waitFor({ timeout: 15000 }).catch(() => undefined)

    for (const [vw, viewport] of VIEWPORTS) {
      await page.setViewportSize(viewport)
      const tag = `${vw} ${role}`

      // ---- Someone else's shop (store B, the long name), on every inner page
      for (const url of innerPages(B, role)) await checkPage(page, tag, url, B)

      // ---- The link leads home, by mouse and by keyboard, and the browser back button returns
      const product = `/store/${B.slug}/products/${B.product}`
      await page.goto(`${WEB}${product}`)
      const link = backTo(page, B)
      if (await appears(link)) {
        await link.first().click()
        await page.waitForURL((u) => u.pathname === `/store/${B.slug}`, { timeout: 15000 }).catch(() => undefined)
        check(`${tag}: "Back to <shop name>" on a product leads to the shop home`, path(page) === `/store/${B.slug}`, path(page))
        await page.goBack()
        await page.waitForURL((u) => u.pathname === product, { timeout: 15000 }).catch(() => undefined)
        check(`${tag}: the browser back button returns to the product`, path(page) === product, path(page))
        await backTo(page, B).first().waitFor({ timeout: 15000 }).catch(() => undefined)
        await backTo(page, B).first().focus()
        await page.keyboard.press('Enter')
        await page.waitForURL((u) => u.pathname === `/store/${B.slug}`, { timeout: 15000 }).catch(() => undefined)
        check(`${tag}: "Back to <shop name>" works from the keyboard`, path(page) === `/store/${B.slug}`, path(page))
      } else {
        check(`${tag}: "Back to <shop name>" on a product leads to the shop home`, false, 'no link')
      }

      // ---- The shop's home itself has no way-back link to itself
      await page.goto(`${WEB}/store/${B.id}`)
      await page.getByRole('link', { name: 'All shops', exact: true }).first().waitFor({ timeout: 20000 }).catch(() => undefined)
      check(`${tag}: the shop home has no "Back to <shop name>" link`, (await backTo(page, B).count()) === 0)

      // ---- Checkout keeps its own parent, the cart
      await page.goto(`${WEB}/store/${B.id}/checkout`)
      const toCart = page.getByRole('link', { name: 'Back to cart', exact: true })
      check(`${tag}: checkout still shows "Back to cart"`, (await appears(toCart)) && (await toCart.first().getAttribute('href')) === `/store/${B.slug}/cart`)

      // ---- The owner, Manager and Cashier on their own shop: the same link, and the store bar unchanged
      if (['owner', 'manager', 'cashier'].includes(role)) {
        await checkPage(page, `${tag} own shop`, `/store/${A.id}/products/${A.product}`, A)
        const bar = page.getByRole('region', { name: 'Your store' })
        check(`${tag} own shop: the "Your store" bar still has one link`, (await appears(bar)) && (await bar.getByRole('link').count()) === 1)
      }
    }
    await context.close()
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All shop name way-back checks passed.' : `${failures} shop name way-back checks failed.`)
process.exit(failures === 0 ? 0 : 1)
