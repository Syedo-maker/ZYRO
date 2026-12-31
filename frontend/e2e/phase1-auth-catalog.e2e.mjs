// Browser test for Phase 1 (registration, login, session persistence, catalog CRUD with
// image upload, logout), run in real Chromium against the real frontend and backend.
//
// Setup and run: see the header of phase2-checkout.e2e.mjs (same servers). Then:
//   node e2e/phase1-auth-catalog.e2e.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { requiredAddress } from './addresses.mjs'

// WEB lets it run against a web app on another port; the default is the usual one.
const WEB = requiredAddress('WEB')
const SHOTS = path.join(import.meta.dirname, 'shots')
fs.mkdirSync(SHOTS, { recursive: true })

let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) failures++
}
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    failures++
    const shown = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 220)).catch(() => '')
    console.log(`FAIL  ${name}  (${String(e.message).split('\n')[0]})  url=${page.url()}  page="${shown}"`)
    console.log('      trace: ' + trace.slice(-14).join(' | '))
    await page.screenshot({ path: path.join(SHOTS, `p1-failure-${name.replace(/\W+/g, '-')}.png`) }).catch(() => undefined)
  }
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const suffix = Date.now().toString(36)
const email = `p1e2e-${suffix}@example.com`
const password = 'password123'
const storeName = `Aurora ${suffix}`

const browser = await chromium.launch()
const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const consoleErrors = []
// Browser network logs for the guest's silent-login 401 and the deliberate bad-upload 400 are expected.
const expected = /Failed to load resource: the server responded with a status of (400|401|409)/
page.on('console', (m) => m.type() === 'error' && !expected.test(m.text()) && consoleErrors.push(m.text()))
page.on('pageerror', (e) => consoleErrors.push(`pageerror ${e.message}`))
page.on('dialog', (d) => d.accept())
const trace = []
page.on('response', (r) => r.url().includes('/api/') && trace.push(`${r.request().method()} ${r.url().replace(WEB, '')} -> ${r.status()}`))
page.on('requestfailed', (r) => trace.push(`FAILED ${r.method()} ${r.url().replace(WEB, '')} ${r.failure()?.errorText}`))
page.on('framenavigated', (f) => f === page.mainFrame() && trace.push(`NAV ${f.url().replace(WEB, '')}`))
page.on('console', (m) => trace.push(`console.${m.type()}: ${m.text().slice(0, 120)}`))

await step('logged-out visitors are sent to login', async () => {
  await page.goto(`${WEB}/admin/products`)
  await page.waitForURL('**/login')
  check('guard: /admin/products redirects a logged-out visitor to /login', true)
  await page.evaluate(() => document.fonts.ready)
  const fonts = await page.evaluate(async () => {
    await Promise.all([document.fonts.load('700 20px "Plus Jakarta Sans"'), document.fonts.load('400 14px "Plus Jakarta Sans"'), document.fonts.load('italic 400 40px "Instrument Serif"')])
    return {
      display: document.fonts.check('700 20px "Plus Jakarta Sans"'),
      body: document.fonts.check('400 14px "Plus Jakarta Sans"'),
      serif: document.fonts.check('italic 400 40px "Instrument Serif"'),
      loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
    }
  })
  check('design: the Plus Jakarta Sans and Instrument Serif web fonts actually load', fonts.display && fonts.body && fonts.serif && fonts.loaded.some((f) => /Plus Jakarta Sans/.test(f)) && fonts.loaded.some((f) => /Instrument Serif/.test(f)), JSON.stringify(fonts.loaded))
  await page.getByRole('link', { name: 'Create one' }).click()
  // The URL changes before React swaps the pages; typing now would fill the old login form.
  await page.getByRole('heading', { name: 'Create your shop' }).waitFor()
})

await step('register', async () => {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByLabel('Shop name').fill(storeName)
  check('register: three fields are enough; the link and the currency are filled in already', await page.getByText(`/s/aurora-${suffix}`).isVisible() && (await page.getByLabel('Shop link').count()) === 0)
  await page.getByRole('button', { name: 'Change', exact: true }).click()
  check('register: store URL is suggested from the shop name', (await page.getByLabel('Shop link').inputValue()) === `aurora-${suffix}`)
  // The address field tidies what is typed as it is typed (lower case, spaces as dashes, nothing else),
  // so the owner sees the address they will really get. It is not sent: the store is made further down.
  const slugField = page.getByLabel('Shop link')
  const slugStatus = page.locator('#storeSlug-status')
  await slugField.fill('Bad Slug!')
  check('register: a typed store URL is tidied into a valid address', (await slugField.inputValue()) === 'bad-slug')
  check('register: the shop link shows the tidied address', (await page.getByLabel('Web address').innerText()).endsWith('/s/bad-slug'))

  // Still invalid after tidying: too short. The browser blocks it before any request.
  const registerCalls = []
  const countRegister = (r) => r.method() === 'POST' && r.url().includes('/auth/register') && registerCalls.push(r.url())
  page.on('request', countRegister)
  await slugField.fill('a!')
  check('register: an address still too short after tidying is explained', (await slugField.inputValue()) === 'a' && (await slugStatus.innerText()) === 'Use at least 3 letters, numbers or dashes.')
  await page.getByRole('button', { name: 'Create shop' }).click()
  await page.waitForTimeout(400)
  check('register: an invalid store URL is blocked by the browser before any request', page.url().endsWith('/register') && registerCalls.length === 0, `${registerCalls.length} register requests`)

  // Still invalid after tidying: a reserved address. The page says so, and the server refuses it too.
  await slugField.fill('Demo Scout Shop')
  await page.getByText('This address cannot be used. Try another.').waitFor()
  check('register: a reserved address is shown tidied and marked as unusable', (await slugField.inputValue()) === 'demo-scout-shop')
  await page.getByRole('button', { name: 'Create shop' }).click()
  await page.getByRole('alert').waitFor()
  check('register: the server refuses the reserved address and no shop is made', page.url().endsWith('/register') && registerCalls.length === 1)
  page.off('request', countRegister)

  // An address another store already has: marked as taken, and the button waits for another one.
  const takenSlug = `p1-taken-${suffix}`
  const taken = await fetch(`${WEB}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `p1e2e-taken-${suffix}@example.com`, password, storeName: 'Taken address', storeSlug: takenSlug }),
  })
  check('register: setup made a shop with the address to collide with', taken.status === 201, String(taken.status))
  await slugField.fill(takenSlug)
  await page.getByText('already taken').waitFor()
  check('register: an address already in use is marked as taken and cannot be submitted', await page.getByRole('button', { name: 'Create shop' }).isDisabled())

  await slugField.fill(`aurora-${suffix}`)
  await page.getByText('available', { exact: true }).waitFor()
  // Sign-up starts on the rupee; this store sells in dollars, so the price checks below read $.
  check('register: the currency choice starts on the Pakistani rupee', (await page.getByLabel('Currency').inputValue()) === 'PKR')
  await page.getByLabel('Currency').selectOption('USD')
  await page.getByRole('button', { name: 'Create shop' }).click()
  await page.waitForURL('**/admin/dashboard')
  await page.getByRole('region', { name: 'Set up your shop' }).waitFor()
  check('register: lands on Home, with the steps for setting the shop up', true)
  await page.getByRole('button', { name: `Account menu for ${email}` }).waitFor()
  await page.getByText(storeName).first().waitFor()
  check('register: header shows the shop name and the account email', true)
  await page.goto(`${WEB}/admin/products`)
  await page.getByText('No products yet').waitFor()
  check('products: empty state for a new shop', true)
})

await step('session persistence across reloads', async () => {
  for (let i = 1; i <= 3; i++) {
    await page.reload()
    await page.getByRole('button', { name: `Account menu for ${email}` }).waitFor()
  }
  check('session: still logged in after three reloads (refresh-token race fixed in Phase 1)', page.url().endsWith('/admin/products'))
})

await step('create a product with an image', async () => {
  // A product goes in one of the store's own categories, chosen from a dropdown, so make two first.
  await page.goto(`${WEB}/admin/categories`)
  for (const name of ['outdoors', 'gear']) {
    await page.getByLabel('New category').fill(name)
    await page.getByRole('button', { name: 'Add category' }).click()
    await page.getByRole('row').filter({ hasText: name }).waitFor()
  }
  await page.goto(`${WEB}/admin/products`)
  await page.getByRole('link', { name: 'Add product' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Trail Mug')
  await page.getByLabel('Description', { exact: true }).fill('Enamel camping mug')
  await page.getByLabel('Price (MRP)').fill('24.5')
  await page.getByLabel('Stock', { exact: true }).fill('6')
  await page.getByLabel('Category').selectOption({ label: 'outdoors' })
  await page.getByLabel('Product image file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await page.getByRole('alert').filter({ hasText: 'Image upload failed' }).waitFor()
  check('form: a non-image file is rejected with a visible error', true)
  await page.getByLabel('Product image file').setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: PNG })
  await page.getByRole('button', { name: 'Remove image' }).waitFor()
  check('form: an uploaded image shows a thumbnail with a named remove button', true)
  check('form: the add-image button has an accessible name', (await page.getByRole('button', { name: 'Add image' }).count()) === 1)
  await page.screenshot({ path: path.join(SHOTS, 'p1-form.png') })
  await page.getByRole('button', { name: 'Save' }).click()
  // The row in the list, not just the name: the "Added "Trail Mug"..." toast shows the name at once,
  // before the list has reloaded, and checking the price then raced the reload.
  const mugRow = page.getByRole('row').filter({ hasText: 'Trail Mug' })
  await mugRow.waitFor()
  const mugText = await mugRow.innerText()
  // The stock is an editable number in the row (its value is not part of the row's text).
  const mugStock = await mugRow.getByRole('spinbutton', { name: 'Stock for Trail Mug' }).inputValue()
  check('products: the new product appears with its price and stock', mugText.includes('$24.50') && mugStock === '6', `${mugText.replace(/\s+/g, ' ').slice(0, 80)} | stock ${mugStock}`)
  const img = page.locator('img').first()
  await img.waitFor()
  const loaded = await img.evaluate((el) => new Promise((res) => (el.complete ? res(el.naturalWidth > 0) : (el.onload = () => res(true), el.onerror = () => res(false)))))
  check('products: the uploaded image actually loads in the list', loaded === true)
  const left = async (loc) => (await loc.boundingBox()).x
  const header = (name) => page.getByRole('columnheader', { name, exact: true })
  const cellWith = (text) => mugRow.getByRole('cell').filter({ hasText: text }).last()
  const headerX = [await left(header('Price')), await left(header('Category'))]
  const cellX = [await left(cellWith('$24.50')), await left(cellWith('outdoors'))]
  check('products: Price and Category headers line up with their values', Math.abs(headerX[0] - cellX[0]) < 4 && Math.abs(headerX[1] - cellX[1]) < 4, `header=${headerX.map(Math.round)} cells=${cellX.map(Math.round)}`)
  await page.screenshot({ path: path.join(SHOTS, 'p1-products.png') })
})

await step('edit and delete', async () => {
  await page.getByRole('link', { name: 'Edit Trail Mug' }).click()
  await page.getByLabel('Price (MRP)').fill('30')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('$30.00').waitFor()
  check('edit: the price change is saved and shown', true)

  await page.getByRole('link', { name: 'Add product' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Camp Stove')
  await page.getByLabel('Price (MRP)').fill('40')
  await page.getByLabel('Stock', { exact: true }).fill('3')
  await page.getByLabel('Category').selectOption({ label: 'gear' })
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByText('Camp Stove').first().waitFor()
  await page.getByRole('link', { name: 'Edit Camp Stove' }).click()
  await page.getByRole('button', { name: 'Delete product' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await page.waitForURL('**/admin/products')
  await page.getByText('Camp Stove', { exact: true }).waitFor({ state: 'detached' })
  check('delete: the product is removed after confirming', true)
  check('delete: the other product is untouched', await page.getByText('Trail Mug').first().isVisible())
})

await step('logout and login', async () => {
  // Sign out lives in the account menu (Prompt 9).
  await page.getByRole('button', { name: /^Account menu for / }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.getByRole('heading', { name: 'Log in' }).waitFor()
  check('logout: returns to the login page', true)
  await page.goto(`${WEB}/admin/products`)
  await page.getByRole('heading', { name: 'Log in' }).waitFor()
  check('logout: the admin area is locked again (session really ended, even after a reload)', true)

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('wrong-password')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.getByText('Invalid credentials').waitFor()
  check('login: a wrong password shows an error and stays on the page', page.url().endsWith('/login'))
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  // Products asked for the login above, so logging in goes back there (not to the dashboard).
  await page.waitForURL('**/admin/products')
  await page.getByText('Trail Mug').first().waitFor()
  check('login: correct password works and the saved product is still there', true)
})

await step('orders nav and empty state work for a fresh store', async () => {
  await page.getByRole('link', { name: 'Orders' }).click()
  await page.getByText('No orders yet').waitFor()
  check('nav: Orders page opens from the sidebar', true)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  check('nav: the owner opens Settings from the sidebar, and the shop sells in the currency chosen at sign-up', (await page.getByRole('region', { name: 'Currency' }).getByLabel('Currency').inputValue()) === 'USD')
})

check('no console errors or uncaught exceptions', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
await browser.close()
console.log(failures === 0 ? '\nAll browser checks passed.' : `\n${failures} browser check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
