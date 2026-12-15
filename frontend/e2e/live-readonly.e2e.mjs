// Read-only checks of the LIVE site (owner's rules, 2026-12-03). They create, change or delete no shop,
// user, product, order, feedback or payment record, and send no email:
//
//   - the hosts' security headers, robots.txt, the sitemap, an API error that reveals nothing, no test routes
//   - the landing page, light and dark, on a computer and a 390px phone
//   - the sign-up form up to the form only: fields, the Store URL helper and its messages; never submitted
//   - the fixed live test account (no shop, no admin role) signs in, gets a protected cookie, stays signed
//     in after a reload, and signs out again (only its own session is touched)
//   - the forgot-password page loads (never submitted, so no email and no reset link)
//   - the demo store, a product page and the cart page load; with one item in a GUEST cart (temporary,
//     never an order) the checkout page offers cash on delivery and bank transfer and no card
//   - the demo owner's dashboard, the Manager's and the Cashier's pages load (nothing is opened or saved;
//     the register is never opened)
//
// It refuses to run without the live test account and the demo password, read from the environment:
//   WEB=https://<site> LIVE_CHECK_EMAIL=... LIVE_CHECK_PASSWORD=... DEMO_PASSWORD=... node e2e/live-readonly.e2e.mjs
// EXPECT_SAME_SITE  the sign-in cookie's SameSite (Lax when the site forwards /api)
// SMOKE_SHOTS       a folder for screenshots (outside the repository)
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const WEB = (process.env.WEB ?? '').replace(/\/+$/, '')
const API = `${WEB}/api/v1`
const SAME_SITE = process.env.EXPECT_SAME_SITE ?? 'Lax'
const SHOTS = process.env.SMOKE_SHOTS
const { LIVE_CHECK_EMAIL, LIVE_CHECK_PASSWORD, DEMO_PASSWORD } = process.env
const DEMO_STORE_SLUG = process.env.DEMO_STORE_SLUG ?? 'demo-scout-video-showcase'
const demo = (who) => `video-${who}@demo.zyro.local`
if (!WEB || !LIVE_CHECK_EMAIL || !LIVE_CHECK_PASSWORD || !DEMO_PASSWORD) {
  console.error('Set WEB, LIVE_CHECK_EMAIL, LIVE_CHECK_PASSWORD and DEMO_PASSWORD (never on the command line in a shared terminal).')
  process.exit(2)
}
if (!/@example\.(com|org|net)$/.test(LIVE_CHECK_EMAIL)) {
  console.error('The live test account must use a reserved example address, so it can never receive real email.')
  process.exit(2)
}
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })

let failures = 0
let passes = 0
const check = (label, ok, detail = '') => {
  if (ok) passes += 1
  else failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const get = async (p) => {
  const res = await fetch(API + p)
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = text }
  return { status: res.status, json }
}

// ---- Without a browser ----
const home = await fetch(`${WEB}/`)
const csp = home.headers.get('content-security-policy') ?? ''
check('the site is served with its security headers', home.status === 200 && /script-src 'self'/.test(csp) && home.headers.get('x-content-type-options') === 'nosniff' && /max-age=/.test(home.headers.get('strict-transport-security') ?? ''))
const deep = await fetch(`${WEB}/store/some-store/cart`)
check('a direct visit to an inner address opens the app, not a 404', deep.status === 200 && (await deep.text()).includes('id="root"'))
check('robots.txt comes from the API', /User-agent: \*/.test(await (await fetch(`${WEB}/robots.txt`)).text()))
check('sitemap.xml comes from the API', (await fetch(`${WEB}/sitemap.xml`)).status === 200)
check('the API answers', (await get('/plans')).status === 200)
check('test-only API routes do not exist', (await get('/__e2e/last-email?to=a@example.com')).status === 404)
const bad = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' })
const badText = await bad.text()
check('an error says nothing about the code behind it', bad.status === 400 && !/node_modules|\.ts:|\.js:|stack/i.test(badText), badText.slice(0, 80))
const demoStore = (await get(`/stores/by-slug/${DEMO_STORE_SLUG}`)).json
const demoProducts = (await get(`/stores/${demoStore?.id}/products?limit=5`)).json
const demoProduct = (demoProducts?.data ?? demoProducts?.items ?? demoProducts ?? [])[0]
check('the demo store has products', Boolean(demoStore?.id && demoProduct?.title))
// The shop directory rule (owner, 2026-12-15): listed from 1 product, "New store" under 3, demo last.
const directory = (await get('/stores?limit=60')).json?.stores ?? []
check('directory: every listed shop has at least 1 product', directory.length > 0 && directory.every((s) => s.productCount >= 1), directory.map((s) => `${s.slug}:${s.productCount}`).join(' '))
check('directory: "New store" marks exactly the real shops with fewer than 3 products', directory.every((s) => s.newStore === (!s.demo && s.productCount < 3)))
check('directory: the demo store comes after every real shop', directory.findIndex((s) => s.demo) === -1 || directory.slice(directory.findIndex((s) => s.demo)).every((s) => s.demo))
const preview = await (await fetch(`${WEB}/store/${demoStore?.id}/products/${demoProduct?.id}`, { headers: { 'User-Agent': 'WhatsApp/2.24.8.78 A' } })).text()
check('a link shared on WhatsApp gets a preview', preview.includes('og:title') && preview.includes('og:image'))

// ---- In a browser ----
const browser = await chromium.launch()
const problems = []
const expected = /Failed to load resource: the server responded with a status of (400|401|402|403|404|409|429|503)/
async function newPage(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'en-US' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on('console', (m) => { if (m.type() === 'error' && !expected.test(m.text())) problems.push(m.text()) })
  page.on('pageerror', (e) => problems.push(e.message))
  return page
}
async function signIn(page, email, pass, landing) {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(pass)
  await page.getByRole('button', { name: /sign in|log in/i }).click()
  await page.waitForURL(landing)
}
/** Ends the page's own session on the server (its refresh token), then closes it. */
async function signOutAndClose(page) {
  await page.evaluate(() => fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' })).catch(() => undefined)
  await page.context().close()
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const imageShown = (locator) => locator.evaluate((el) => new Promise((done) => {
  const ok = () => done(el.complete && el.naturalWidth > 0)
  if (el.complete) ok()
  else { el.addEventListener('load', ok); el.addEventListener('error', ok) }
}))

async function run(name, viewport) {
  const label = (s) => `${name}: ${s}`
  const shot = async (page, s) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${s}.png`) }).catch(() => undefined) }
  let current
  const step = async (s, page, fn) => {
    current = page
    try {
      await fn()
      await shot(current, s.replace(/\W+/g, '-'))
    } catch (err) {
      check(label(s), false, `${String(err.message).split('\n')[0]} at ${current.url()}`)
      await shot(current, `failed-${s.replace(/\W+/g, '-')}`)
    }
  }
  const visitor = await newPage(viewport)

  await step('landing page, light and dark', visitor, async () => {
    await visitor.goto(WEB)
    await visitor.getByRole('link', { name: 'Start your store free' }).first().waitFor()
    check(label('the landing page opens and fits'), await fits(visitor))
    await visitor.getByRole('complementary', { name: 'Cookies' }).getByRole('button', { name: 'OK' }).click()
    const background = () => visitor.evaluate(() => getComputedStyle(document.body).backgroundColor)
    const dark = await background()
    await visitor.getByRole('button', { name: 'Light theme' }).first().click()
    await visitor.waitForFunction((was) => getComputedStyle(document.body).backgroundColor !== was, dark)
    check(label('light mode changes the page'), true)
    await visitor.getByRole('button', { name: 'Dark theme' }).first().click()
    await visitor.waitForFunction((was) => getComputedStyle(document.body).backgroundColor === was, dark)
    check(label('dark mode comes back'), true)
  })

  await step('shop directory', visitor, async () => {
    await visitor.goto(`${WEB}/shop`)
    const cards = visitor.getByRole('list').first().locator(':scope > li')
    await cards.first().waitFor()
    const texts = await cards.allInnerTexts()
    const shown = directory.slice(0, texts.length)
    check(label('/shop shows the listed shops'), texts.length === Math.min(directory.length, 24), `${texts.length} cards`)
    check(label('each new store carries the "New store" badge, and no other shop does'), shown.every((s, i) => /New store/.test(texts[i] ?? '') === s.newStore))
    check(label('the demo store carries the "Demo store" badge'), shown.every((s, i) => /Demo store/.test(texts[i] ?? '') === s.demo))
    check(label('/shop fits'), await fits(visitor))
  })

  await step('sign-up form (never submitted)', visitor, async () => {
    let submitted = 0
    const watch = (r) => { if (r.method() === 'POST' && /\/auth\/register/.test(r.url())) submitted += 1 }
    visitor.on('request', watch)
    await visitor.goto(`${WEB}/register`)
    for (const field of ['Email', 'Store name', 'Store URL', 'Currency your prices are in']) await visitor.getByLabel(field, { exact: field !== 'Email' }).first().waitFor()
    await visitor.getByLabel('Password', { exact: true }).waitFor()
    await visitor.getByLabel('Store name').fill('Live Check Form Only')
    check(label('the Store URL is suggested from the store name'), (await visitor.getByLabel('Store URL').inputValue()) === 'live-check-form-only')
    await visitor.getByLabel('Store URL').fill('Bad Slug!')
    check(label('a typed Store URL is tidied as it is typed'), (await visitor.getByLabel('Store URL').inputValue()) === 'bad-slug')
    check(label('the store link shows the tidied address'), (await visitor.getByLabel('Your store link').innerText()).endsWith('/s/bad-slug'))
    await visitor.getByLabel('Store URL').fill('a')
    check(label('a too-short Store URL is explained'), (await visitor.locator('#storeSlug-status').innerText()) === 'Use at least 3 letters, numbers or dashes.')
    await visitor.getByLabel('Store URL').fill('Demo Scout Shop')
    await visitor.getByText('This address cannot be used. Try another.').waitFor()
    check(label('a reserved Store URL is marked as unusable'), true)
    check(label('the sign-up form fits'), await fits(visitor))
    visitor.off('request', watch)
    check(label('the sign-up form was never sent'), submitted === 0, `${submitted} sign-up requests`)
  })

  await step('forgot password page (never submitted)', visitor, async () => {
    await visitor.goto(`${WEB}/forgot-password`)
    await visitor.getByRole('heading', { name: 'Forgot your password?' }).waitFor()
    check(label('the forgot-password page loads'), await visitor.getByRole('button', { name: 'Send reset link' }).isVisible())
  })

  await step('live test account: sign in, cookie, stay signed in, sign out', visitor, async () => {
    const page = await newPage(viewport)
    current = page
    await signIn(page, LIVE_CHECK_EMAIL, LIVE_CHECK_PASSWORD, /\/shop/)
    check(label('the live test account signs in'), true)
    const cookie = (await page.context().cookies()).find((c) => c.httpOnly)
    check(label('sign-in sets a protected cookie'), Boolean(cookie?.secure) && cookie?.sameSite === SAME_SITE, `${cookie?.sameSite}, secure ${cookie?.secure}`)
    // One fresh page load (a reload): the app restores the session from the cookie. A signed-in account
    // with no shop is then sent from the dashboard to the shops; a signed-out visitor to sign-in.
    const restored = page.waitForResponse((r) => r.url().includes('/auth/refresh'))
    await page.goto(`${WEB}/admin/dashboard`)
    await restored
    await page.waitForURL(/\/(shop|login)/)
    check(label('still signed in after a reload'), /\/shop/.test(page.url()), page.url().replace(WEB, ''))
    await signOutAndClose(page)
  })

  const shopper = await newPage(viewport)
  await step('demo store, product, cart and checkout pages', shopper, async () => {
    await shopper.goto(`${WEB}/store/${demoStore.id}`)
    const image = shopper.locator('main img').first()
    await image.waitFor()
    const src = (await image.getAttribute('src')) ?? ''
    check(label('the demo store shows its pictures'), (await imageShown(image)) && /\/demo-assets\/|\.blob\.core\.windows\.net\//.test(src), new URL(src, WEB).host)
    check(label('the demo store fits'), await fits(shopper))
    await shopper.goto(`${WEB}/store/${demoStore.id}/products/${demoProduct.id}`)
    await shopper.getByRole('heading', { name: demoProduct.title }).first().waitFor()
    check(label('a product page loads'), true)
    await shopper.goto(`${WEB}/store/${demoStore.id}/cart`)
    await shopper.getByRole('heading', { name: 'Your cart' }).waitFor()
    check(label('the cart page loads'), true)
    // One item in a guest cart (temporary storage, never an order and never an email), only so the
    // checkout page shows its payment choices. Nothing is placed.
    await shopper.goto(`${WEB}/store/${demoStore.id}`)
    await shopper.getByRole('button', { name: /Add to cart/ }).first().click()
    await shopper.getByRole('link', { name: /Cart, 1 item/ }).waitFor()
    await shopper.goto(`${WEB}/store/${demoStore.id}/checkout`)
    await shopper.getByRole('heading', { name: 'Checkout' }).waitFor()
    await shopper.getByRole('radio', { name: /cash on delivery/i }).waitFor()
    check(label('checkout offers cash on delivery and bank transfer'), (await shopper.getByRole('radio', { name: /cash on delivery/i }).count()) === 1 && (await shopper.getByRole('radio', { name: /bank or wallet transfer/i }).count()) === 1)
    check(label('checkout offers no card, and no Stripe line'), (await shopper.getByRole('radio', { name: /^card/i }).count()) === 0 && !(await shopper.content()).includes('Secure checkout by Stripe'))
    check(label('checkout fits'), await fits(shopper))
  })
  await shopper.context().close()

  await step('demo owner dashboard (read only)', visitor, async () => {
    const page = await newPage(viewport)
    current = page
    await signIn(page, demo('owner'), DEMO_PASSWORD, /\/admin/)
    await page.goto(`${WEB}/admin/dashboard`)
    await page.getByRole('region', { name: 'AI usage this month' }).getByText('AI content generations').waitFor()
    check(label('the dashboard loads'), await fits(page))
    const panel = page.getByRole('complementary', { name: 'Trending products' })
    await panel.getByRole('listitem').first().waitFor()
    check(label('Product Scout shows trending products'), (await panel.getByRole('listitem').count()) > 0)
    await page.goto(`${WEB}/admin/products`)
    await page.getByText(demoProduct.title).first().waitFor()
    check(label('the products page loads'), true)
    await signOutAndClose(page)
  })

  await step('Manager and Cashier pages (read only)', visitor, async () => {
    const manager = await newPage(viewport)
    current = manager
    await signIn(manager, demo('manager'), DEMO_PASSWORD, /\/admin/)
    await manager.goto(`${WEB}/admin/theme`)
    await manager.getByText(/Only the store owner can change/).waitFor()
    check(label('the Manager cannot open Theme Studio'), true)
    await signOutAndClose(manager)
    const cashier = await newPage(viewport)
    current = cashier
    await signIn(cashier, demo('cashier'), DEMO_PASSWORD, /\/(admin|pos)/)
    await cashier.goto(`${WEB}/pos/${demoStore.id}`)
    // The register page loads; it is never opened (no shift is started).
    await cashier.getByRole('heading', { name: 'Open the register' }).or(cashier.getByLabel('Scan a SKU or search products')).first().waitFor()
    check(label('the register page loads for the Cashier'), true)
    await cashier.goto(`${WEB}/admin/categories`)
    await cashier.getByRole('status').filter({ hasText: 'Categories need the Products permission' }).waitFor()
    check(label('the Cashier is kept out of owner pages'), true)
    await signOutAndClose(cashier)
  })

  await visitor.context().close()
}

await run('desktop', { width: 1440, height: 900 })
await run('phone', { width: 390, height: 844 })
await browser.close()

const blocked = problems.filter((p) => /Content Security Policy|Refused to/i.test(p))
check('the browser blocked nothing', blocked.length === 0, blocked[0])
check('the browser reported no errors', problems.length === 0, problems[0])
console.log(`\n${passes} checks passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
