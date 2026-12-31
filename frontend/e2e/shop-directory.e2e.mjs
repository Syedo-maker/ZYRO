// The public shop directory, /shop (Prompt 9, Issue 1), at 1280 px and 390 px:
// - a customer sees every shop that qualifies (listed by its owner, at least 1 product; owner's rule
//   from 2026-12-15) and not one with no product, with public information only;
// - a shop with fewer than 3 products carries a "New store" badge, one with 3 or more does not;
// - the one showcase demo store carries a "Demo store" badge and comes after every real shop;
// - no shops at all reads as an honest empty state with a next step;
// - a failing API reads as an error with Try again, never as an empty list; a slow one says so.
//
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/shop-directory.e2e.mjs
// The e2e server names "demo-scout-verify-showcase" as the showcase; this spec makes it when missing.
// API_ROOT is the e2e server's own address (default http://localhost:5000).
// Creates e2e- shops; backend/scripts/cleanup-test-data.ts removes them.
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${WEB}/api/v1`
// The e2e server itself, for its test-only routes (as e2e/feedback.e2e.mjs).
const ROOT = requiredAddress('API_ROOT')
const suffix = Date.now().toString(36)
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const appears = (locator, timeout = 15000) => locator.waitFor({ timeout }).then(() => true, () => false)
async function api(method, path, { token, body } = {}) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, json: text ? JSON.parse(text) : null }
}
async function shop(tag, name, products) {
  const email = `e2e-dir-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: 'password123', storeName: name, storeSlug: `e2e-dir-${tag}-${suffix}`, currency: 'PKR' } })
  const token = reg.json.accessToken
  const { id: storeId, slug } = (await api('GET', '/users/me/stores', { token })).json[0]
  for (const title of products) await api('POST', `/stores/${storeId}/products`, { token, body: { title, price: 900, stock: 5, category: 'kitchen' } })
  return { storeId, slug, email }
}

const full = await shop('full', `E2E Directory Full ${suffix}`, ['Clay Cup', 'Steel Pot', 'Tea Tray'])
const few = await shop('few', `E2E Directory Few ${suffix}`, ['Clay Cup'])
const none = await shop('none', `E2E Directory None ${suffix}`, [])
// The showcase demo store: made once per database, reused afterwards.
let showcase = await api('GET', '/stores/by-slug/demo-scout-verify-showcase')
if (showcase.status !== 200) {
  const made = await shop('showcase', 'Demo: E2E Showcase', ['Clay Cup', 'Steel Pot', 'Tea Tray', 'Spice Box'])
  await fetch(`${ROOT}/__e2e/make-demo-store`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId: made.storeId, suffix: 'showcase' }) }).catch(() => null)
  showcase = await api('GET', '/stores/by-slug/demo-scout-verify-showcase')
}

const browser = await chromium.launch()
try {
  for (const width of [1280, 390]) {
    const tag = `[${width}]`
    const page = await (await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } })).newPage()

    // 1. A shop with a product is listed; one with none is not. Searched by this run's suffix, so
    //    other shops in a busy local database do not matter.
    await page.goto(`${WEB}/shop`)
    await page.getByLabel('Search shops').fill(suffix)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    check(`${tag} a shop with 3 products is listed`, await appears(page.getByRole('heading', { name: `E2E Directory Full ${suffix}` })))
    check(`${tag} a shop with 1 product is listed`, await appears(page.getByRole('heading', { name: `E2E Directory Few ${suffix}` })))
    check(`${tag} a shop with no product is not`, !(await page.getByRole('heading', { name: `E2E Directory None ${suffix}` }).isVisible()))
    const fewCard = page.locator('li', { has: page.getByRole('heading', { name: `E2E Directory Few ${suffix}` }) })
    check(`${tag} the 1-product shop carries a "New shop" badge`, /New shop/.test(await fewCard.innerText().catch(() => '')))
    // A long shop name next to a badge must not widen the list on a phone (it did on 2026-12-15).
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check(`${tag} the list fits the screen, long names and badges included`, overflow <= 0, `${overflow}px wider`)
    const card = page.locator('li', { has: page.getByRole('heading', { name: `E2E Directory Full ${suffix}` }) })
    const cardText = await card.innerText()
    check(`${tag} the card shows public information only`, !/@|example\.com|plan|revenue|order/i.test(cardText), cardText.replace(/\s+/g, ' '))
    check(`${tag} the card is not marked as a demo`, !/Demo shop/.test(cardText))
    check(`${tag} the 3-product shop has no "New shop" badge`, !/New shop/.test(cardText))
    check(`${tag} the card opens that shop`, (await card.getByRole('link').getAttribute('href')) === `/store/${full.slug}`)

    // 2. The showcase demo store: badge, and after every real shop.
    if (showcase.status === 200) {
      await page.goto(`${WEB}/shop`)
      const cards = page.locator('main li', { has: page.locator('h2') })
      await appears(cards)
      // Every page of the list, so the demo shop, always last, is on screen.
      const more = page.getByRole('button', { name: 'Show more shops' })
      while (await more.isVisible()) {
        const n = await cards.count()
        await more.click()
        await page.waitForFunction((c) => document.querySelectorAll('main li h2').length > c || ![...document.querySelectorAll('main button')].some((b) => /Show more/.test(b.textContent)), n, { timeout: 15000 })
      }
      const texts = await cards.allInnerTexts()
      const demoAt = texts.findIndex((t) => /Demo shop/.test(t))
      check(`${tag} the showcase demo shop is listed with a "Demo shop" badge`, demoAt >= 0)
      check(`${tag} it comes after every real shop`, demoAt >= 0 && texts.slice(demoAt).every((t) => /Demo shop/.test(t)), `at ${demoAt + 1} of ${texts.length}`)
      check(`${tag} only one shop carries the badge`, texts.filter((t) => /Demo shop/.test(t)).length === 1)
      check(`${tag} the demo shop is never marked "New shop"`, demoAt >= 0 && !/New shop/.test(texts[demoAt] ?? ''))
    } else {
      check(`${tag} the showcase demo shop could be set up for this check`, false, `by-slug answered ${showcase.status}`)
    }

    // 3. No shops at all: an honest empty state with a next step.
    await page.route(/\/api\/v1\/stores(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stores: [], total: 0, limit: 24, offset: 0 }) }))
    await page.goto(`${WEB}/shop`)
    check(`${tag} empty: "No shops are listed yet"`, await appears(page.getByRole('heading', { name: 'No shops are listed yet' })))
    check(`${tag} empty: says what it takes to be listed`, await page.getByText('A shop appears here once it has a product and is open.').isVisible())
    check(`${tag} empty: a next step`, await page.getByRole('main').getByRole('link', { name: 'Start free' }).isVisible())
    await page.unrouteAll({ behavior: 'wait' })

    // 4. A failing API is an error with Try again, never an empty list; Try again then loads.
    let down = true
    await page.route(/\/api\/v1\/stores(\?|$)/, (route) =>
      down ? route.fulfill({ status: 500, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'Something went wrong on our side', status: 500 }) }) : route.continue(),
    )
    await page.goto(`${WEB}/shop`)
    check(`${tag} failing API: an error with Try again`, await appears(page.getByRole('button', { name: 'Try again' })))
    check(`${tag} failing API: never "No shops are listed yet"`, !(await page.getByText(/No shops are listed yet|No shops matched/).isVisible()))
    down = false
    await page.getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {})
    check(`${tag} failing API: Try again loads the shops`, await appears(page.locator('main li h2 a, main li h3 a').first()))
    await page.unrouteAll({ behavior: 'wait' })

    // 5. A slow API (the server waking up): a labelled spinner, then the waking message.
    let release
    const held = new Promise((r) => (release = r))
    await page.route(/\/api\/v1\/stores(\?|$)/, async (route) => {
      await held
      await route.continue().catch(() => {})
    })
    await page.goto(`${WEB}/shop`)
    check(`${tag} slow API: "Loading shops"`, await appears(page.getByText('Loading shops'), 3000))
    check(`${tag} slow API: the waking message after a few seconds`, await appears(page.getByText('Waking up the server, this can take up to a minute the first time.'), 8000))
    release()
    check(`${tag} slow API: the shops appear once it answers`, await appears(page.locator('main li h2 a, main li h3 a').first()))
    await page.unrouteAll({ behavior: 'wait' })
    await page.context().close()
  }

  // 6. The owner's Settings say what the shop needs, in the owner's words (2026-12-15).
  for (const who of [none, few]) {
    const owner = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
    await owner.goto(`${WEB}/login`)
    await owner.getByLabel('Email').fill(who.email)
    await owner.getByLabel('Password').fill('password123')
    await owner.getByRole('button', { name: /log in|log in/i }).click()
    await owner.waitForURL(/\/admin\//, { timeout: 20000 }).catch(() => undefined)
    await owner.goto(`${WEB}/admin/settings`)
    const panel = owner.getByRole('region', { name: 'Shop list' })
    await panel.waitFor()
    const told = await panel.getByText('Add at least 1 product to appear in the shop list.').count()
    check(`settings: ${who === none ? 'a shop with no product is told what it needs to be listed' : 'a shop that is listed is told nothing'}`, told === (who === none ? 1 : 0))
    await owner.context().close()
  }
} catch (err) {
  failures += 1
  console.log(`FAIL  unexpected error: ${err.message.split('\n')[0]}`)
} finally {
  await browser.close()
}

console.log(failures === 0 ? 'All shop directory checks passed.' : `${failures} shop directory check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
