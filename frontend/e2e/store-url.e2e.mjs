// The Store URL field on "Create your store", and the short link it makes (2026-11):
//   - filled from the store name as it is typed (accents off, spaces as dashes), still editable
//   - cleaned while edited by hand, with the helper text and a live preview of the link
//   - "available" or "already taken", checked a moment after typing stops
//   - creating the store works as before, and /s/<address> opens it; an unknown address is a 404
//
// Setup: the e2e server and `npm run dev` in the frontend, then:  node e2e/store-url.e2e.mjs
// (WEB and API_ROOT point it at other ports.) Afterwards run backend/scripts/cleanup-test-data.ts.
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const visible = (locator) => locator.first().waitFor({ timeout: 10000 }).then(() => true, () => false)

// A store that already has an address, to be "already taken".
const takenSlug = `e2e-taken-${suffix}`
const reg = await fetch(`${API}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `e2e-url-taken-${suffix}@example.com`, password: 'password123', storeName: 'Taken Shop', storeSlug: takenSlug }) })
if (reg.status !== 201) throw new Error(`register: ${reg.status}`)

const browser = await chromium.launch()
const problems = []
try {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  await p.goto(`${WEB}/register`)
  const slug = p.getByLabel('Shop link')
  const status = p.locator('#storeSlug-status')
  const link = p.getByLabel('Web address')

  // A name with no letters for a link: the field opens by itself.
  await p.getByLabel('Shop name').fill('دکان')
  await p.getByLabel('Email').focus()
  check('a name that gives no link opens the link field', await visible(slug))
  await p.reload()
  await p.getByLabel('Shop name').fill(`Café Lahore & Co ${suffix}`)
  await p.getByRole('button', { name: 'Change', exact: true }).click()
  const filled = await slug.inputValue()
  check('the address is filled from the shop name: lower case, accents off, dashes', filled === `cafe-lahore-co-${suffix}`, filled)
  check('the link preview shows the full store link', (await link.innerText()) === `${WEB}/s/${filled}`, await link.innerText())
  check('a free address says "available"', await visible(status.getByText('available', { exact: true })))

  await slug.fill(takenSlug)
  check('an address another shop has says "already taken"', await visible(status.getByText('already taken')))
  check('and the form cannot be sent with it', await p.getByRole('button', { name: 'Create shop' }).isDisabled())

  await slug.fill('My Shop!')
  check('typing by hand is cleaned as it goes', (await slug.inputValue()) === 'my-shop', await slug.inputValue())
  await slug.fill('ab')
  check('a too-short address is explained', await visible(status.getByText('Use at least 3 letters')))

  await p.getByLabel('Shop name').fill('Something else')
  check('once edited by hand, the address no longer follows the name', (await slug.inputValue()) === 'ab')

  const mine = `e2e-url-${suffix}`
  await slug.fill(mine)
  await visible(status.getByText('available', { exact: true }))
  await p.getByLabel('Email').fill(`e2e-url-${suffix}@example.com`)
  await p.getByLabel('Password', { exact: true }).fill('password123')
  await p.getByRole('button', { name: 'Create shop' }).click()
  await p.waitForURL('**/admin/**')
  check('the shop is created as before', true)

  const shopper = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  shopper.on('pageerror', (e) => problems.push(e.message))
  await shopper.goto(`${WEB}/s/${mine}`)
  await shopper.waitForURL(`**/store/${mine}`)
  check('the short link opens the shop page', await visible(shopper.getByRole('heading', { name: 'Something else' })), shopper.url())
  await shopper.goto(`${WEB}/s/e2e-nobody-${suffix}`)
  check('an unknown short link is the 404 page', await visible(shopper.getByRole('heading', { name: /not found|can.t find|doesn.t exist/i })))

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await phone.goto(`${WEB}/register`)
  await phone.getByLabel('Shop name').fill(`A very long shop name for a small phone screen ${suffix}`)
  check('on a phone the form, with its link preview, fits the screen', await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
} catch (err) {
  failures += 1
  console.log('FAIL  the journey stopped:', String(err.message).split('\n')[0])
} finally {
  await browser.close()
}
check('no script errors in the browser', problems.length === 0, problems[0])
console.log(failures === 0 ? '\nAll store URL checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
