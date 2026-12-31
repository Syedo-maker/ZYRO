// Follow every link as each role (Prompt 15, item 6). Starts at the role's own home and follows every
// link on the page, and every link inside a menu that opens (buttons with aria-expanded), until no new
// page turns up. For each page it finds the row in the shared route map (src/lib/routeMap.ts), its
// parent, and checks that the way back the table gives is on screen: the right words and a real link
// to the right address. Roles: visitor, customer, owner, Manager, Cashier, platform admin. At 1280 px.
//
// Link check per role (Prompt 15, item 10): a role never sees a link to a page it cannot open. A link
// that lands on a different page (the page sends them away), or on a page that only says the account
// lacks the permission for it ("Ask the store owner if you need it."), is a failure.
//
// Forward then back, per role (Prompt 15, item 9): for every page found with a "Back to ..." link in
// the route map, the crawl goes forward from the page that links to it, by clicking that link, then
// clicks "Back to ..." and checks it lands on the parent the table gives. Then the browser's back button
// must return to the page itself.
//
// It only follows links and opens menus. It never presses a button that changes data.
//
// Each role signs in once, so no account is signed in twice at the same time (the known sign-in
// refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/route-crawl.e2e.mjs
// CRAWL_OUT=<file> also writes every page found, per role, as JSON (for documentation/Route_Map.md).
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { ROUTE_MAP, fill, findRoute } from '../src/lib/routeMap.ts'
import { backLabel } from '../src/lib/navigation.ts'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = `${(process.env.ROLE ?? '').slice(0, 2)}${Date.now().toString(36)}`
const PASSWORD = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const e2e = (path, body) => fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())

async function store(tag, name) {
  const email = `e2e-crawl-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-crawl-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const product = (await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag}`, price: 450, stock: 10, category: 'kitchen' } })).json.id
  await api('PATCH', `/stores/${id}/payments/settings`, { token, body: { codEnabled: true } })
  return { email, token, id, slug, product, name }
}

// ---- Set-up: store A (with a Manager and a Cashier), store B (the shop everyone browses), a
// customer and a platform admin with no store.
const A = await store('a', 'E2E Crawl Home')
const B = await store('b', 'E2E Crawl Shop')
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-crawl-${role}-${suffix}@example.com`
  if ((await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })).status !== 201) throw new Error(role)
}
const shopperEmail = `e2e-crawl-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-crawl-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })
const SHOPS = { [A.id]: A.name, [B.id]: B.name, [A.slug]: A.name, [B.slug]: B.name }

/** Each role: who signs in, and their own home (where the crawl starts). */
const ROLES = {
  visitor: { email: null, home: '/' },
  customer: { email: shopperEmail, home: '/shop' },
  owner: { email: A.email, home: '/admin/dashboard' },
  manager: { email: staff.manager, home: '/admin/dashboard' },
  cashier: { email: staff.cashier, home: `/pos/${A.id}` },
  admin: { email: adminEmail, home: '/admin/platform' },
}

/** Only our two test shops are followed into; the shop list may show other test shops. */
function followable(pathname) {
  const m = pathname.match(/^\/(store|pos)\/([^/]+)/)
  if (m && m[2] !== 'login' && !SHOPS[m[2]]) return false
  const support = pathname.match(/^\/admin\/platform\/shops\/([^/]+)/)
  if (support && !SHOPS[support[1]]) return false
  return !pathname.startsWith('/api') && !pathname.startsWith('/dev/')
}

/**
 * The way back the table gives for this page, as this role sees it: { label, to } for a link,
 * { prefix, to } when only the start of the words is fixed, or null when the page needs none.
 */
function wayBack(pathname, role) {
  const found = findRoute(pathname)
  if (!found) return { missingRow: true }
  const { entry, params } = found
  const home = ROLES[role].home
  const b = entry.back
  switch (b.kind) {
    case 'none':
    case 'list':
      return { absent: true }
    case 'error-home':
      return null
    case 'dashboard-fallback':
      if (pathname.startsWith('/admin/platform')) return { label: 'Back to Platform', to: '/admin/platform' }
      return { label: backLabel(home), to: home }
    case 'fixed':
      return { label: b.label, to: fill(b.to, params) }
    case 'tabs':
      return { label: 'Register', to: `/pos/${params.storeId}` }
    default:
      return null
  }
}

/** The parent page in the table, in words, for the report. */
function parentOf(pathname, role) {
  const w = wayBack(pathname, role)
  if (!w || w.absent) return '-'
  if (w.missingRow) return 'NO ROW'
  return w.to ? (findRoute(w.to)?.entry.path ?? w.to) : w.label
}

const browser = await chromium.launch()
const problems = []
const report = {}

// One plan payment from store A's owner (as in plan-payments.e2e.mjs), so the platform admin finds a
// payment to open in the queue and the crawl reaches the plan payment page.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeklEQVR4nO3PUQkAIBTAwJfBmKYzoiH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWPHYBk4TBDzDRWcMAAAAASUVORK5CYII=', 'base64')
{
  await fetch(`${ROOT}/__e2e/plan-proof-reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reply: { readable: true, amount: 3000, currency: 'PKR', date: new Date().toISOString().slice(0, 10), receiverName: 'Zyro Demo', receiverAccount: '****0001', reference: null, transactionId: `CRAWL-${suffix}`, editingSigns: [], confidence: 0.97 } }) })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const p = await context.newPage()
  await p.goto(`${WEB}/login`)
  await p.getByLabel('Email').fill(A.email)
  await p.getByLabel('Password').fill(PASSWORD)
  await p.getByRole('button', { name: /log in|log in/i }).click()
  await p.waitForURL(/\/admin/)
  await p.goto(`${WEB}/admin/upgrade`)
  await p.getByRole('button', { name: 'Get my reference code' }).click()
  await p.getByLabel('Payment screenshot').setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer: png })
  await p.getByLabel('Transaction ID (from your receipt)').fill(`CRAWL-${suffix}`)
  await p.getByRole('button', { name: 'Send for review' }).click()
  await p.getByText('Your payment is being reviewed.').first().waitFor({ timeout: 15000 }).catch(() => undefined)
  await context.close()
}

/** Every same-site link on the page, including links inside menus that open with a button. */
async function linksOn(page) {
  const hrefs = new Set()
  const collect = async () => {
    for (const h of await page.$$eval('a[href]', (as) => as.filter((a) => !a.hasAttribute('download')).map((a) => a.getAttribute('href')))) hrefs.add(h)
  }
  await collect()
  const toggles = page.locator('button[aria-expanded="false"]:visible')
  const n = Math.min(await toggles.count(), 8)
  for (let i = 0; i < n; i++) {
    const t = toggles.nth(i)
    if (!(await t.isVisible().catch(() => false))) continue
    await t.click({ timeout: 3000 }).catch(() => undefined)
    await page.waitForTimeout(150)
    await collect()
    await page.keyboard.press('Escape').catch(() => undefined)
  }
  const out = new Set()
  for (const h of hrefs) {
    if (!h || h.startsWith('#') || h.startsWith('mailto:') || h.startsWith('tel:')) continue
    const u = new URL(h, WEB)
    if (u.origin !== new URL(WEB).origin) continue
    out.add(u.pathname.replace(/\/+$/, '') || '/')
  }
  return [...out]
}

try {
  // ROLE=owner crawls as one of them, so several can run side by side.
  for (const [role, r] of Object.entries(ROLES).filter(([name]) => !process.env.ROLE || name === process.env.ROLE)) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(`${role}: ${e.message}`))
    if (r.email) {
      await page.goto(`${WEB}/login`)
      await page.getByLabel('Email').fill(r.email)
      await page.getByLabel('Password').fill(PASSWORD)
      await page.getByRole('button', { name: /log in|log in/i }).click()
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
    }
    // A filled cart in store B, so the cart leads on to checkout.
    await page.goto(`${WEB}/store/${B.id}/products/${B.product}`)
    await page.getByRole('button', { name: /add to cart/i }).first().click().catch(() => undefined)
    await page.getByRole('link', { name: /^Cart, 1 item/ }).first().waitFor({ timeout: 15000 }).catch(() => undefined)

    // The shop list may not show our two shops on its first page, so both are starting points as well.
    const queue = [r.home, `/store/${A.slug}`, `/store/${B.slug}`]
    const seen = new Set(queue)
    const pages = []
    /** For each page found, the page whose link led to it (where "forward" starts). */
    const via = new Map()
    while (queue.length && pages.length < 120) {
      const path = queue.shift()
      await page.goto(`${WEB}${path}`)
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
      const landed = new URL(page.url()).pathname.replace(/\/+$/, '') || '/'
      const row = findRoute(landed)?.entry.path ?? 'NO ROW'
      const want = wayBack(landed, role)
      let status = 'fine'
      let detail = ''
      if (want?.missingRow) status = 'missing'
      else if (want?.absent) {
        // No back button where the header already leads (the rule in documentation/Front_End_Plan.md).
        const extra = await page.locator('main').getByRole('link', { name: /^Back to / }).count()
        if (extra > 0) status = 'not needed, but there'
      } else if (want) {
        const link = want.label.endsWith('to ') ? null : page.getByRole('link', { name: want.label, exact: true })
        const n = link ? await link.count() : 0
        const hrefs = []
        for (let i = 0; i < n; i++) hrefs.push(await link.nth(i).getAttribute('href'))
        if (n === 0) status = 'missing'
        else if (want.to && !hrefs.includes(want.to)) status = 'wrong'
        detail = `"${want.label}"${want.to ? ` to ${want.to}` : ''}${n ? '' : ' not on screen'}${status === 'wrong' ? `, goes to ${hrefs.join(' ')}` : ''}`
      }
      const redirected = landed !== path
      pages.push({ path, landed, row, parent: parentOf(landed, role), status, detail, via: via.get(path) ?? null, want })
      // A page that only says this account lacks its permission is a page the role cannot open.
      if (path !== r.home && !redirected) {
        const blocked = await page.getByText('Ask the shop owner if you need it.', { exact: false }).count()
        check(`${role}: the link to ${path} opens a page this role can use (not a "needs permission" page)`, blocked === 0)
      }
      // A link that lands somewhere else is a link to a page this role cannot open, unless its row
      // says the page sends people on at once (/admin opens Products, /pos opens the register).
      if (redirected && path !== r.home) {
        const back = findRoute(path)?.entry.back
        // "Your orders" asks a visitor to log in first, then shows them.
        const onPurpose = (back?.kind === 'none' && /at once|opens/.test(back.why)) || (role === 'visitor' && landed === `${path}/login`)
        check(`${role}: the link to ${path} opens that page (it is not sent elsewhere)`, onPurpose, `landed on ${landed}`)
      }
      if (!redirected || !seen.has(landed)) {
        seen.add(landed)
        check(`${role}: ${landed}${redirected ? ` (from ${path})` : ''} [${row}] way back ${status}`, status === 'fine', detail)
      }
      for (const next of await linksOn(page)) {
        if (seen.has(next) || !followable(next)) continue
        seen.add(next)
        via.set(next, landed)
        queue.push(next)
      }
    }

    // Forward then back: from the page that links to it, click the link; then "Back to ..." must land
    // on the parent from the table, and the browser's back button must return to the page.
    let tried = 0
    for (const p of pages) {
      const w = p.want
      if (!w || w.missingRow || w.absent || !w.to || p.status !== 'fine' || p.landed !== p.path || !p.via) continue
      // The register's tab bar is its way back: tabs are checked by route-map.e2e.mjs.
      if (findRoute(p.path)?.entry.back.kind === 'tabs') continue
      tried += 1
      await page.goto(`${WEB}${p.via}`)
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
      // The first visible link whose address is this page (it may carry a ?query).
      const findForward = () =>
        page.$$eval(
          'a[href]',
          (as, want) => as.findIndex((a) => a.offsetParent !== null && (new URL(a.getAttribute('href'), location.href).pathname.replace(/\/+$/, '') || '/') === want),
          p.path,
        )
      let idx = await findForward()
      if (idx < 0) {
        // The link sits in a menu that opens: open the menus one by one until it shows.
        const toggles = page.locator('button[aria-expanded="false"]:visible')
        for (let i = 0; i < Math.min(await toggles.count(), 8) && idx < 0; i++) {
          await toggles.nth(i).click({ timeout: 3000 }).catch(() => undefined)
          await page.waitForTimeout(150)
          idx = await findForward()
        }
      }
      if (idx >= 0) await page.locator('a[href]').nth(idx).click({ timeout: 5000 }).catch(() => undefined)
      await page.waitForURL((u) => (u.pathname.replace(/\/+$/, '') || '/') === p.path, { timeout: 10000 }).catch(() => undefined)
      const at = () => new URL(page.url()).pathname.replace(/\/+$/, '') || '/'
      const forwardOk = at() === p.path
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
      const back = page.getByRole('link', { name: w.label, exact: true }).filter({ visible: true })
      // The page may still be loading (pages load on demand): wait for its way back first.
      await back.first().waitFor({ timeout: 10000 }).catch(() => undefined)
      let target = null
      for (let i = 0; i < (await back.count()); i++) if ((await back.nth(i).getAttribute('href')) === w.to) target = back.nth(i)
      if (target) await target.click({ timeout: 5000 }).catch(() => undefined)
      await page.waitForURL((u) => (u.pathname.replace(/\/+$/, '') || '/') === w.to, { timeout: 10000 }).catch(() => undefined)
      const backOk = at() === w.to
      await page.goBack().catch(() => undefined)
      await page.waitForURL((u) => (u.pathname.replace(/\/+$/, '') || '/') === p.path, { timeout: 10000 }).catch(() => undefined)
      const historyOk = at() === p.path
      check(
        `${role}: forward ${p.via} -> ${p.path}, "${w.label}" -> ${w.to}, browser back -> ${p.path}`,
        forwardOk && backOk && historyOk,
        forwardOk ? (backOk ? (historyOk ? '' : `browser back went to ${at()}`) : `"${w.label}" went to ${at()}`) : `the link did not open ${p.path}`,
      )
    }
    console.log(`  ${role}: forward then back tried on ${tried} pages`)
    report[role] = pages.map((pg) => {
      const { want: _want, ...rest } = pg
      return rest
    })
    const rows = new Set(pages.map((p) => p.row))
    console.log(`  ${role}: ${pages.length} pages, ${rows.size} rows of the route map`)
    await context.close()
  }
  const covered = new Set(Object.values(report).flatMap((ps) => ps.map((p) => p.row)))
  const notReached = ROUTE_MAP.map((r) => r.path).filter((p) => !covered.has(p))
  console.log(`  rows reached by following links: ${covered.size} of ${ROUTE_MAP.length}`)
  console.log(`  rows no link leads to (opened directly by route-map.e2e.mjs instead): ${notReached.join(', ')}`)
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
if (process.env.CRAWL_OUT) writeFileSync(process.env.CRAWL_OUT, JSON.stringify({ shops: { A: A.id, B: B.id }, report }, null, 2))
console.log(failures === 0 ? 'All crawl checks passed.' : `${failures} crawl checks failed.`)
process.exit(failures === 0 ? 0 : 1)
