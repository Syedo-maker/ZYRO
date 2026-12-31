// The way back from a product (Prompt 15, items 1 to 3). On a product page, a "Way back" row shows,
// in this order: "Back to <shop name>", "Back to all shops", then the person's own home link, only
// for a role that has one (owner and Manager: dashboard, Cashier: register, platform admin:
// Platform). Shoppers and visitors get the first two only and never a dashboard, register or
// Platform link. A very long shop name is shortened with "..." on one line. On a 390 px phone,
// "Back to <shop name>" is visible without scrolling and at least 44 px tall. The order confirmation
// pages (order placed, card payment result) also lead back to the shop by name. At 1280 px and 390 px.
//
// Each role signs in once and the same window is resized, so no account is signed in twice at the
// same time (the known sign-in refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back-product.e2e.mjs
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
  const email = `e2e-wbpr-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-wbpr-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag}`, price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${id}/payments/settings`, { token, body: { codEnabled: true } })
  return { email, token, id, slug, product, name }
}

// ---- Set-up: store A (the owner's own, with a Manager and Cashier), store B with a very long name
// (the shop everyone browses), a shopper and a platform admin with no store.
const A = await store('a', 'E2E Shazam')
const B = await store('b', 'E2E Shazam Lahore Clay and Chai Pottery Workshop for Handmade Tea Cups, Saucers and Serving Bowls')
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-wbpr-${role}-${suffix}@example.com`
  const r = await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })
  if (r.status !== 201) throw new Error(`${role}: ${r.status}`)
}
const shopperEmail = `e2e-wbpr-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wbpr-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

/** Each role: who signs in, and the third link (their own home), or null when the role has none. */
const ROLES = {
  visitor: { email: null, home: null },
  customer: { email: shopperEmail, home: null },
  owner: { email: A.email, home: { to: '/admin/dashboard', label: 'Back to dashboard' }, own: true },
  manager: { email: staff.manager, home: { to: '/admin/dashboard', label: 'Back to dashboard' }, own: true },
  cashier: { email: staff.cashier, home: { to: `/pos/${A.id}`, label: 'Back to the register' }, own: true },
  admin: { email: adminEmail, home: { to: '/admin/platform', label: 'Back to Platform' } },
}

const browser = await chromium.launch()
const problems = []
const VIEWPORTS = [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]
const wayBack = (page) => page.getByRole('navigation', { name: 'Way back' })
const privateLinks = (page) => page.locator('a[href^="/admin"], a[href^="/pos"]').count()

/** Checks the "Way back" row on one product page. */
async function checkProduct(page, tag, shop, home, viewportHeight) {
  const url = `/store/${shop.id}/products/${shop.product}`
  await page.goto(`${WEB}${url}`)
  const row = wayBack(page)
  if (!(await appears(row))) return check(`${tag}: ${url} has a "Way back" row`, false, 'not there')
  const want = [{ to: `/store/${shop.slug}`, label: `Back to ${shop.name}` }, { to: '/shop', label: 'Back to all shops' }, ...(home ? [home] : [])]
  const links = row.getByRole('link')
  const got = []
  for (let i = 0; i < (await links.count()); i++) got.push({ to: await links.nth(i).getAttribute('href'), label: (await links.nth(i).textContent()).trim() })
  check(`${tag}: the row has ${want.map((w) => `"${w.label.length > 30 ? 'Back to <shop name>' : w.label}"`).join(', then ')}, in that order`, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got.map((g) => g.label.slice(0, 30))))
  let allTall = true
  for (let i = 0; i < (await links.count()); i++) {
    const b = await links.nth(i).boundingBox()
    if (!b || b.height < 44) allTall = false
  }
  check(`${tag}: every link in the row is 44 px or taller`, allTall)
  // The shop's name: one line, shortened with "..." when it does not fit.
  const shopLink = row.getByRole('link').first()
  const fit = await shopLink.evaluate((a) => {
    const span = [...a.querySelectorAll('span')].find((s) => s.textContent.startsWith('Back to'))
    return { oneLine: a.getBoundingClientRect().height <= 48, cut: span ? span.scrollWidth > span.clientWidth + 1 : false, ellipsis: span ? getComputedStyle(span).textOverflow : '', title: a.getAttribute('title') }
  })
  check(`${tag}: the shop link stays on one line`, fit.oneLine)
  if (shop === B && viewportHeight === 844) check(`${tag}: a very long shop name is shortened with "..." and the full name is in its tooltip`, fit.cut && fit.ellipsis === 'ellipsis' && fit.title === `Back to ${shop.name}`, JSON.stringify(fit))
  if (viewportHeight === 844) {
    const box = await shopLink.boundingBox()
    check(`${tag}: "Back to <shop name>" is visible without scrolling on a phone`, !!box && box.y >= 0 && box.y + box.height <= viewportHeight && (await page.evaluate(() => window.scrollY)) === 0, box ? `top ${Math.round(box.y)} px, ${Math.round(box.height)} px tall` : 'no box')
  }
  if (!home) check(`${tag}: no dashboard, register or Platform link anywhere on the page`, (await privateLinks(page)) === 0)
  check(`${tag}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
}

try {
  for (const [role, r] of Object.entries(ROLES)) {
    const context = await browser.newContext({ viewport: VIEWPORTS[0][1] })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    if (r.email) {
      await page.goto(`${WEB}/login`)
      await page.getByLabel('Email').fill(r.email)
      await page.getByLabel('Password').fill(PASSWORD)
      await page.getByRole('button', { name: /log in|sign in/i }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
    }
    for (const [vw, viewport] of VIEWPORTS) {
      await page.setViewportSize(viewport)
      const tag = `${vw} ${role}`
      // ---- Someone else's shop (B), and the role's own shop (A) for its owner and staff
      await checkProduct(page, `${tag}, other shop`, B, r.home, viewport.height)
      if (r.own) await checkProduct(page, `${tag}, own shop`, A, r.home, viewport.height)

      // ---- Each link leads where it says
      const url = `/store/${B.id}/products/${B.product}`
      for (const [label, to] of [[`Back to ${B.name}`, `/store/${B.slug}`], ['Back to all shops', '/shop'], ...(r.home ? [[r.home.label, r.home.to]] : [])]) {
        await page.goto(`${WEB}${url}`)
        const link = wayBack(page).getByRole('link', { name: label, exact: true })
        if (!(await appears(link))) {
          check(`${tag}: "${label.length > 30 ? 'Back to <shop name>' : label}" leads to ${to}`, false, 'no link')
          continue
        }
        await link.first().click()
        await page.waitForURL((u) => u.pathname === to, { timeout: 15000 }).catch(() => undefined)
        check(`${tag}: "${label.length > 30 ? 'Back to <shop name>' : label}" leads to ${to}`, new URL(page.url()).pathname === to, new URL(page.url()).pathname)
      }

      // ---- The order confirmation pages lead back to the shop by name
      for (const p of [`/store/${B.id}/checkout/placed`, `/store/${B.id}/checkout/placed?order=e2e-order&method=cod`, `/store/${B.id}/checkout/success`]) {
        await page.goto(`${WEB}${p}`)
        const link = page.getByRole('link', { name: `Back to ${B.name}`, exact: true })
        const ok = (await appears(link)) && (await link.first().getAttribute('href')) === `/store/${B.slug}`
        const box = ok ? await link.first().boundingBox() : null
        check(`${tag}: ${p.replace(B.id, 'B')} shows "Back to <shop name>", 44 px or taller`, ok && !!box && box.height >= 44, box ? `${Math.round(box.height)} px` : 'no link')
      }
    }
    await context.close()
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All product way-back checks passed.' : `${failures} product way-back checks failed.`)
process.exit(failures === 0 ? 0 : 1)
