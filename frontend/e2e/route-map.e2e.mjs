// The route map on screen (December 2026): opens the pages listed in the shared route map
// (src/lib/routeMap.ts) as each role, and checks that the way back on screen is the one the table
// gives, and that there is none where the table says the header already leads: the right words, a real link to the right address, at least 44 px tall, and no sideways
// scroll. At 1280 px and 390 px. A row that needs data this spec does not make (one plan payment,
// one order, a card payment result) is covered by its own spec and skipped here.
//
// Each role signs in once and the same window is resized, so no account is signed in twice at the
// same time (see the known sign-in refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/route-map.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { ROUTE_MAP, fill } from '../src/lib/routeMap.ts'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const PASSWORD = 'password123'
let failures = 0
let checked = 0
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
  const email = `e2e-rmap-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-rmap-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag}`, price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${id}/payments/settings`, { token, body: { codEnabled: true } })
  await api('POST', `/stores/${id}/site/pages`, { token, body: { title: 'x', body: 'A page the shop wrote.' } })
  const collection = (await api('POST', `/stores/${id}/catalog/collections`, { token, body: { title: 'Cups', kind: 'chosen', productIds: [product] } })).json.id
  return { email, token, id, slug, product, collection, name }
}

// ---- Set-up: store A with its Cashier, store B (the shop everyone browses), a shopper, a platform admin.
const A = await store('a', 'E2E Route Map Home')
const B = await store('b', 'E2E Route Map Shop')
const cashierEmail = `e2e-rmap-cashier-${suffix}@example.com`
if ((await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: cashierEmail, name: 'E2E cashier', password: PASSWORD, role: 'cashier' } })).status !== 201) throw new Error('cashier')
const shopperEmail = `e2e-rmap-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-rmap-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

/** Each role: who signs in, and their own home (the logo's address). */
const ROLES = {
  visitor: { email: null, home: '/' },
  shopper: { email: shopperEmail, home: '/shop' },
  owner: { email: A.email, home: '/admin/dashboard' },
  cashier: { email: cashierEmail, home: `/pos/${A.id}` },
  admin: { email: adminEmail, home: '/admin/platform' },
}
const PARAMS = { storeId: B.id, productId: B.product, collectionId: B.collection, slug: 'x' }

/**
 * The address to open for a row as this role, and the link the table says should be there, or null
 * when this row is not checked for this role.
 */
function expected(row, role) {
  const r = ROLES[role]
  const params = row.area === 'register' || row.path.startsWith('/pos/') ? { ...PARAMS, storeId: A.id } : PARAMS
  const url = fill(row.path.replace(/\/\*$/, '/no-such-page'), params)
  if (row.path === '*') return { url: '/no-such-page', name: role === 'visitor' ? 'Go to the home page' : null, to: r.home, any: true }
  const b = row.back
  switch (b.kind) {
    case 'none':
      // The rule: no back button where the header already leads. Checked on every page the role can open.
      if (row.area === 'dashboard' ? role !== 'owner' : row.area === 'platform' ? role !== 'admin' : row.area === 'register' ? role !== 'cashier' : false) return null
      if (/at once|email|production/.test(b.why)) return null
      if (row.area === 'sign-in' && role !== 'visitor') return null
      if (row.path.endsWith('/account') && role === 'visitor') return null
      if (row.path.includes('/account/') && role !== 'visitor') return null
      if (row.path.includes('/checkout/')) return null
      return { url, none: true }
    case 'list':
      return { url, none: true }
    case 'dashboard-fallback':
      return role === 'owner' ? { url, name: 'Back to dashboard', to: r.home } : null
    case 'fixed':
      if (/:(id|orderId)\b/.test(row.path) || row.path.endsWith('/review')) return null
      if (row.area === 'platform') return role === 'admin' ? { url, name: b.label, to: fill(b.to, params) } : null
      if (row.area === 'dashboard') return role === 'owner' ? { url, name: b.label, to: fill(b.to, params) } : null
      // A shop's own pages link to it by its name in the address, whatever the address opened had.
      return { url, name: b.label, to: fill(b.to, row.path.startsWith('/store/') ? { ...params, storeId: B.slug } : params) }
    case 'tabs':
      if (role !== 'cashier' || row.path.endsWith('/summary')) return null
      return { url, name: 'Register', to: `/pos/${A.id}` }
    case 'error-home':
      if (row.path.startsWith('/store/')) return { url, name: 'Back to the shop', to: `/store/${B.slug}`, any: true }
      if (row.path.startsWith('/pos/')) return role === 'cashier' ? { url, name: 'Back to the register', to: `/pos/${A.id}`, any: true } : null
      return null
    default:
      return null
  }
}

const browser = await chromium.launch()
const problems = []
const VIEWPORTS = [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]

try {
  for (const [role, r] of Object.entries(ROLES)) {
    const context = await browser.newContext({ viewport: VIEWPORTS[0][1] })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    if (r.email) {
      await page.goto(`${WEB}/login`)
      await page.getByLabel('Email').fill(r.email)
      await page.getByLabel('Password').fill(PASSWORD)
      await page.getByRole('button', { name: /log in|log in/i }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
    }
    // A filled cart in store B, so its checkout page opens.
    await page.goto(`${WEB}/store/${B.id}/products/${B.product}`)
    await page.getByRole('button', { name: /add to cart/i }).first().click()
    await page.getByRole('link', { name: /^Cart, 1 item/ }).first().waitFor({ timeout: 15000 }).catch(() => undefined)

    for (const [vw, viewport] of VIEWPORTS) {
      await page.setViewportSize(viewport)
      for (const row of ROUTE_MAP) {
        const want = expected(row, role)
        if (!want) continue
        const name = want.name ?? (role === 'visitor' ? 'Go to the home page' : null)
        const tag = `${vw} ${role}: ${row.path}`
        await page.goto(`${WEB}${want.url}`)
        if (want.none) {
          await appears(page.locator('main h1, main h2, main form'))
          checked += 1
          check(`${tag} has no back button (${row.back.why ?? 'opened from a link'})`, (await page.locator('main').getByRole('link', { name: /^Back to / }).count()) === 0)
          check(`${tag} has no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
          continue
        }
        // The 404 page for a signed-in person words the link by its home ("Go to dashboard" and so on).
        const link = name ? page.getByRole('link', { name, exact: true }) : page.locator(`main a[href="${want.to}"]`)
        if (!(await appears(link))) {
          check(`${tag} shows ${name ? `"${name}"` : `a link to ${want.to}`}`, false, 'did not appear')
          continue
        }
        checked += 1
        const href = await link.first().getAttribute('href')
        const box = await link.first().boundingBox()
        const tallEnough = want.short || (!!box && box.height >= 44)
        check(`${tag} shows ${name ? `"${name}"` : 'its way back'}, a real link to ${want.to}${want.short ? '' : ', 44 px or taller'}`, href === want.to && tallEnough, `${href}, ${box ? Math.round(box.height) : 0} px`)
        check(`${tag} has no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      }
    }
    await context.close()
  }
  check('the table was checked on screen for many pages', checked >= 100, String(checked))
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? `All route map checks passed (${checked} pages).` : `${failures} route map checks failed.`)
process.exit(failures === 0 ? 0 : 1)
