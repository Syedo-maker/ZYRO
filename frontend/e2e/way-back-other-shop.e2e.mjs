// Someone else's shop (December 2026): a signed-in owner, Manager, Cashier or platform admin who opens
// another store sees a bar with two links, "Back to all shops" first (to /shop) and then their own
// home ("Back to dashboard", "Back to the register" or "Back to Platform"), on the shop's home,
// product, catalogue, cart and checkout pages. On their own store the bar is unchanged: one link back
// to the dashboard or register, and no shop list link. Visitors and shoppers see no bar and no link
// into a dashboard, register or Platform. At 1280 px and 390 px.
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back-other-shop.e2e.mjs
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

async function store(tag) {
  const email = `e2e-wbo-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: `E2E Other ${tag}`, storeSlug: `e2e-wbo-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag}`, price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${id}/payments/settings`, { token, body: { codEnabled: true } })
  return { email, token, id, slug, product }
}

// ---- Set-up: store A with its Manager and Cashier, store B (someone else's shop), a shopper and a platform admin.
const A = await store('a')
const B = await store('b')
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-wbo-${role}-${suffix}@example.com`
  const r = await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })
  if (r.status !== 201) throw new Error(`${role}: ${r.status}`)
}
const shopperEmail = `e2e-wbo-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wbo-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

/** Each role: who signs in, their home, the label of the way home, and whether store A is their own. */
const ROLES = {
  admin: { email: adminEmail, home: '/admin/platform', label: 'Back to Platform', ownsA: false },
  owner: { email: A.email, home: '/admin/dashboard', label: 'Back to dashboard', ownsA: true },
  manager: { email: staff.manager, home: '/admin/dashboard', label: 'Back to dashboard', ownsA: true },
  cashier: { email: staff.cashier, home: `/pos/${A.id}`, label: 'Back to the register', ownsA: true },
  shopper: { email: shopperEmail, home: null, label: null, ownsA: false },
  visitor: { email: null, home: null, label: null, ownsA: false },
}
const SHOP_B = `/store/${B.slug}`
const B_PAGES = [SHOP_B, `${SHOP_B}/products/${B.product}`, `${SHOP_B}/products?category=kitchen`, `${SHOP_B}/cart`, `${SHOP_B}/checkout`]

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
const homeBar = (page) => page.getByRole('region', { name: 'Your home' })
const storeBar = (page) => page.getByRole('region', { name: 'Your store' })
const privateLinks = (page) => page.locator('a[href^="/admin"], a[href^="/pos"]').count()
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
/** The link's href, or null when it is not there (without waiting for it). */
const hrefOf = async (link) => ((await link.count()) ? link.first().getAttribute('href') : null)
async function tall(link) {
  const box = (await link.count()) ? await link.first().boundingBox() : null
  return { ok: !!box && box.height >= 44, h: box ? Math.round(box.height) : 0 }
}
/** A filled cart in store B, so its checkout page opens. */
async function fillCartB(page) {
  await page.goto(`${WEB}${SHOP_B}/products/${B.product}`)
  await page.getByRole('button', { name: /add to cart/i }).first().click()
  await page.getByRole('link', { name: /^Cart, 1 item/ }).first().waitFor({ timeout: 15000 }).catch(() => undefined)
}

try {
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    for (const role of Object.keys(ROLES)) {
      const r = ROLES[role]
      const tag = `${vw} ${role}`
      const { page, context } = await open(r.email, viewport)
      await fillCartB(page)

      // ---- Someone else's shop, on every page of it
      for (const url of B_PAGES) {
        await page.goto(`${WEB}${url}`)
        await page.getByRole('link', { name: 'All shops', exact: true }).first().waitFor({ timeout: 20000 })
        const where = url.replace(SHOP_B, 'shop B') || 'shop B'
        if (r.home) {
          const bar = homeBar(page)
          if (!(await appears(bar))) {
            check(`${tag}: ${where} shows the bar`, false, 'did not appear')
            continue
          }
          const links = bar.getByRole('link')
          const names = await links.allInnerTexts()
          check(`${tag}: ${where} bar shows "Back to all shops" first, then "${r.label}"`, names.length === 2 && names[0] === 'Back to all shops' && names[1] === r.label, names.join(' | '))
          const all = bar.getByRole('link', { name: 'Back to all shops', exact: true })
          const home = bar.getByRole('link', { name: r.label, exact: true })
          check(`${tag}: ${where} "Back to all shops" goes to /shop`, (await hrefOf(all)) === '/shop')
          check(`${tag}: ${where} "${r.label}" goes to ${r.home}`, (await hrefOf(home)) === r.home)
          const t1 = await tall(all)
          const t2 = await tall(home)
          check(`${tag}: ${where} both links are 44 px or taller`, t1.ok && t2.ok, `${t1.h} px, ${t2.h} px`)
        } else {
          check(`${tag}: ${where} shows no bar`, (await homeBar(page).count()) === 0 && (await storeBar(page).count()) === 0)
          check(`${tag}: ${where} has no dashboard, register or Platform link`, (await privateLinks(page)) === 0)
        }
        check(`${tag}: ${where} has no sideways scroll`, await noOverflow(page))
      }

      // ---- The links work: by mouse to /shop from a product page, by keyboard to the person's home
      if (r.home) {
        await page.goto(`${WEB}${SHOP_B}/products/${B.product}`)
        const all = homeBar(page).getByRole('link', { name: 'Back to all shops', exact: true })
        if (!(await appears(all, 8000))) check(`${tag}: "Back to all shops" leads to the shop list`, false, 'no link')
        else {
          await all.click()
          await page.waitForURL('**/shop', { timeout: 15000 }).catch(() => undefined)
          check(`${tag}: "Back to all shops" leads to the shop list`, path(page) === '/shop', path(page))
          await page.goBack()
          await page.waitForURL(`**${SHOP_B}/products/${B.product}`, { timeout: 15000 }).catch(() => undefined)
          check(`${tag}: the browser back button returns to the product`, path(page) === `${SHOP_B}/products/${B.product}`, path(page))
        }
        await page.goto(`${WEB}${SHOP_B}`)
        const home = homeBar(page).getByRole('link', { name: r.label, exact: true })
        if (await appears(home)) {
          await home.focus()
          await page.keyboard.press('Enter')
          await page.waitForURL((u) => u.pathname === r.home, { timeout: 15000 }).catch(() => undefined)
          check(`${tag}: "${r.label}" works from the keyboard and leads to ${r.home}`, path(page) === r.home, path(page))
        }
      }

      // ---- Their own store: the bar as it was, one link, no shop list link
      if (r.ownsA) {
        await page.goto(`${WEB}/store/${A.id}`)
        const bar = storeBar(page)
        if (await appears(bar)) {
          const names = await bar.getByRole('link').allInnerTexts()
          check(`${tag}: on their own store the bar is unchanged ("${r.label}" only)`, names.length === 1 && names[0] === r.label, names.join(' | '))
          check(`${tag}: and it still says "You are viewing your store as shoppers see it."`, (await bar.getByText('You are viewing your store as shoppers see it.').count()) === 1)
        } else {
          check(`${tag}: on their own store the "Your store" bar shows`, false, 'did not appear')
        }
        check(`${tag}: their own store has no "Your home" bar`, (await homeBar(page).count()) === 0)
      }
      await context.close()
    }
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All other-shop checks passed.' : `${failures} other-shop checks failed.`)
process.exit(failures === 0 ? 0 : 1)
