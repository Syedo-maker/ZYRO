// A page opened from a link starts at the top (Prompt 15, found by the Shazam check for item 4). On a
// 390 px phone, tapping a product low on a shop's page used to open the product page already scrolled
// down, so "Back to <shop name>" and the page's title were off screen. Now a link opens the new page at
// the top, while the browser's back button still returns to the page as it was left.
//
// Checked as a visitor and as an owner (on someone else's shop, and in the dashboard) at 390 px:
// - shop home, scrolled down, tap a product: the product page is at the top and "Back to <shop name>"
//   is on screen without scrolling;
// - the browser's back button returns to the shop home;
// - a link inside the dashboard (the menu) opens the next page at the top;
// - a filter that only changes the address's ?query (a category) does not jump to the top.
//
// Each role signs in once (the known sign-in refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/scroll-top.e2e.mjs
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
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}

// ---- Set-up: shop B with enough products that the last one sits below the fold on a phone, in two
// categories; the owner of shop A browses it.
async function store(tag, name, count) {
  const email = `e2e-scroll-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-scroll-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const { id, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  const products = []
  for (let i = 1; i <= count; i++) {
    const r = await api('POST', `/stores/${id}/products`, { token, body: { title: `Clay Cup ${tag} ${i}`, price: 400 + i, stock: 10, category: i % 2 ? 'kitchen' : 'garden' } })
    products.push(r.json.id)
  }
  return { email, token, id, slug, products, name }
}
const A = await store('a', 'E2E Scroll Home', 1)
const B = await store('b', 'E2E Scroll Shop', 10)

const browser = await chromium.launch()
const problems = []
const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY))
const path = (page) => new URL(page.url()).pathname

async function productFromShop(page, who) {
  await page.goto(`${WEB}/store/${B.id}`)
  // The last product card on the shop's home, scrolled into view (well below the top on a phone).
  const cards = page.locator(`main a[href^="/store/${B.slug}/products/"]`)
  await cards.first().waitFor({ timeout: 15000 })
  const last = cards.last()
  await last.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  const before = await scrollY(page)
  const href = await last.getAttribute('href')
  await last.click()
  await page.waitForURL((u) => u.pathname === new URL(href, WEB).pathname, { timeout: 15000 })
  const back = page.getByRole('banner').getByRole('link', { name: B.name, exact: true })
  await back.first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(300)
  const after = await scrollY(page)
  const box = await back.first().boundingBox()
  check(`${who}: the shop was scrolled down before the tap`, before > 200, `${before} px`)
  check(`${who}: the product page opens at the top`, after === 0, `${after} px`)
  check(`${who}: the shop's name, the way home, is on screen without scrolling`, !!box && box.y >= 0 && box.y + box.height <= 844, box ? `top ${Math.round(box.y)} px` : 'no link')
  await page.goBack()
  await page.waitForURL((u) => u.pathname === `/store/${B.slug}`, { timeout: 15000 }).catch(() => undefined)
  check(`${who}: the back button returns to the shop`, path(page) === `/store/${B.slug}`, path(page))
}

try {
  // ---- A visitor
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    await productFromShop(page, 'visitor')

    // A category filter only changes ?category=, so the list does not jump to the top.
    await page.goto(`${WEB}/store/${B.id}/products`)
    const filter = page.locator(`a[href*="category="]`).last()
    await filter.waitFor({ timeout: 15000 })
    await filter.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, 120))
    await page.waitForTimeout(200)
    const y = await scrollY(page)
    if (y > 0) {
      await filter.click()
      await page.waitForURL((u) => u.search.includes('category='), { timeout: 10000 }).catch(() => undefined)
      await page.waitForTimeout(400)
      check('visitor: a category filter (only ?category= changes) keeps the place on the page', (await scrollY(page)) > 0, `${await scrollY(page)} px`)
    }
    await context.close()
  }

  // ---- An owner: on someone else's shop, then in the dashboard
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    await page.goto(`${WEB}/login`)
    await page.getByLabel('Email').fill(A.email)
    await page.getByLabel('Password').fill(PASSWORD)
    await page.getByRole('button', { name: /log in|log in/i }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
    await productFromShop(page, 'owner')

    // In the dashboard: scroll down, open the menu, go to Settings; it opens at the top.
    await page.goto(`${WEB}/admin/dashboard`)
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => undefined)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await page.waitForTimeout(300)
    const before = await scrollY(page)
    await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
    await page.waitForURL((u) => u.pathname === '/admin/settings', { timeout: 15000 })
    await page.waitForTimeout(400)
    if (before > 0) check('owner: a dashboard menu link opens the next page at the top', (await scrollY(page)) === 0, `${await scrollY(page)} px (was ${before} px)`)
    else console.log('  (the dashboard was not tall enough to scroll on this data; menu check skipped)')
    await context.close()
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All scroll checks passed.' : `${failures} scroll checks failed.`)
process.exit(failures === 0 ? 0 : 1)
