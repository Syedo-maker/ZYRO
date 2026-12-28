// A slow, sleeping or unreachable API (Prompt 9). The demo API runs on a free server that sleeps; the
// first request after a quiet spell can take about a minute, and the proxy in front may answer with an
// error page meanwhile. This checks, at 1280 px and 390 px, that nobody sees a blank page, a false
// "Store not found", raw words like "Failed to fetch", or gets signed out while their session is valid.
//
// The slowness is made in the browser (request interception); the server is the normal e2e server.
//   WEB=http://localhost:5173 node e2e/slow-api.e2e.mjs
// Creates one e2e- owner; backend/scripts/cleanup-test-data.ts removes it.
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${WEB}/api/v1`
const suffix = Date.now().toString(36)
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** Waits for something to appear; false (not an exception) when it does not, so the check names the failure. */
const appears = (locator, timeout = 15000) => locator.waitFor({ timeout }).then(() => true, () => false)
const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

const email = `e2e-slow-${suffix}@example.com`
const reg = await fetch(`${API}/auth/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: 'password123', storeName: `E2E Slow ${suffix}`, storeSlug: `e2e-slow-${suffix}`, currency: 'PKR' }),
})
const token = (await reg.json()).accessToken
const storeId = (await (await fetch(`${API}/users/me/stores`, { headers: { Authorization: `Bearer ${token}` } })).json())[0].id

const browser = await chromium.launch()
try {
  for (const width of [1280, 390]) {
    const tag = `[${width}]`
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } })
    const page = await context.newPage()
    await page.goto(`${WEB}/login`)
    await page.getByLabel(/email/i).fill(email)
    await page.getByLabel(/password/i).fill('password123')
    await page.getByRole('button', { name: /log in/i }).click()
    await page.waitForURL(/\/admin\//)

    // 1. The session restore is slow (the server waking up): a labelled loading screen, then the
    //    waking message, then the dashboard. Never a blank page.
    let release
    const held = new Promise((r) => (release = r))
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await held
      await route.continue()
    })
    await page.goto(`${WEB}/admin/dashboard`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(800)
    check(`${tag} slow restore: the dashboard says it is loading instead of a blank page`, await page.getByText('Loading your dashboard').isVisible())
    await page.waitForTimeout(4500)
    check(`${tag} slow restore: the waking message shows after a few seconds`, await page.getByText('Waking up the server, this can take up to a minute the first time.').isVisible())
    release()
    check(`${tag} slow restore: the dashboard opens once the server answers`, await appears(page.getByRole('link', { name: 'Products' }).first()))
    await page.waitForTimeout(500)
    check(`${tag} the waking message goes away when nothing is slow`, !(await page.getByText(/Waking up the server/).isVisible()))
    await page.unrouteAll({ behavior: 'wait' })

    // 2. The proxy answers the restore with an error page (asleep or restarting): the owner is NOT
    //    signed out; they get plain words and Try again, and Try again opens the dashboard.
    let gatewayDown = true
    await page.route('**/api/v1/auth/refresh', (route) =>
      gatewayDown ? route.fulfill({ status: 504, contentType: 'text/html', body: '<html>Gateway Timeout</html>' }) : route.continue(),
    )
    await page.goto(`${WEB}/admin/dashboard`)
    check(`${tag} proxy error on restore: a Try again button`, await appears(page.getByRole('button', { name: 'Try again' })))
    const text = await bodyText(page)
    check(`${tag} proxy error on restore: plain words, not the status name`, /starting up or busy/i.test(text) && !/gateway|504/i.test(text), text.slice(0, 120))
    check(`${tag} proxy error on restore: still on the dashboard address, not sent to log in`, new URL(page.url()).pathname === '/admin/dashboard')
    gatewayDown = false
    await page.getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {})
    check(`${tag} proxy error on restore: Try again opens the dashboard, still signed in`, (await appears(page.getByRole('link', { name: 'Products' }).first())) && new URL(page.url()).pathname === '/admin/dashboard')
    await page.unrouteAll({ behavior: 'wait' })

    // 3. No connection at all while restoring.
    await page.route('**/api/v1/auth/refresh', (route) => route.abort('internetdisconnected'))
    await page.goto(`${WEB}/admin/orders`)
    check(`${tag} offline restore: a Try again button`, await appears(page.getByRole('button', { name: 'Try again' })))
    const offline = await bodyText(page)
    check(`${tag} offline restore: "Could not reach ZYRO", never "Failed to fetch"`, /Could not reach ZYRO/.test(offline) && !/Failed to fetch/i.test(offline), offline.slice(0, 120))
    await page.unrouteAll({ behavior: 'wait' })

    // 4. A storefront whose store request fails is not "Store not found": it says it did not load,
    //    with Try again, and Try again shows the store.
    let storeDown = true
    await page.route(`**/api/v1/stores/${storeId}`, (route) =>
      storeDown && route.request().method() === 'GET' ? route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' }) : route.continue(),
    )
    await page.goto(`${WEB}/store/${storeId}`)
    await appears(page.getByRole('button', { name: 'Try again' }).or(page.getByText('Store not found')))
    const store = await bodyText(page)
    check(`${tag} failing store request: "This store did not load", not "Store not found"`, /This store did not load/.test(store) && !/Store not found/.test(store), store.slice(0, 100))
    storeDown = false
    await page.getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {})
    check(`${tag} failing store request: Try again shows the store`, await appears(page.getByRole('link', { name: `E2E Slow ${suffix}` }).first()))
    await page.unrouteAll({ behavior: 'wait' })

    // 5. A store that really does not exist still says so.
    await page.goto(`${WEB}/store/e2e-no-such-store-${suffix}`)
    check(`${tag} a store that does not exist still says "Store not found"`, await appears(page.getByText('Store not found')))

    // 6. A read that fails on the way (a dropped connection) is retried by itself. Every read in the
    //    first second is dropped (the development build asks twice), so only the retry, two seconds
    //    later, can load the store. The second starts at the first read, not at page.goto, so a slow
    //    page load cannot let the first read through.
    let dropped = 0
    let dropUntil = 0
    await page.route(`**/api/v1/stores/${storeId}`, (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      if (!dropUntil) dropUntil = Date.now() + 1000
      if (Date.now() < dropUntil) {
        dropped += 1
        return route.abort('connectionreset')
      }
      return route.continue()
    })
    await page.goto(`${WEB}/store/${storeId}`)
    const shown = await appears(page.getByRole('link', { name: `E2E Slow ${suffix}` }).first())
    const errorShown = await page.getByRole('button', { name: 'Try again' }).isVisible()
    check(`${tag} one dropped read is retried automatically, no error shown`, shown && dropped >= 1 && !errorShown, `dropped ${dropped}, shown ${shown}, error ${errorShown}`)
    await page.unrouteAll({ behavior: 'wait' })
    await context.close()
  }
} catch (err) {
  failures += 1
  console.log(`FAIL  unexpected error: ${err.message.split('\n')[0]}`)
} finally {
  await browser.close()
}

console.log(failures === 0 ? 'All slow-API checks passed.' : `${failures} slow-API check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
