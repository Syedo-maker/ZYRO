// "Send feedback" and the feedback inbox in a real browser (2026-12).
//
//   1. Signed out, from the landing page: empty form errors, then a message is sent; on a phone the form fits.
//   2. A store owner, from the dashboard header: the account is linked.
//   3. From a demo store's footer; a real store's footer has no button.
//   4. A failed send keeps what was typed, and sending again works.
//   5. A platform admin sees the totals, searches, filters, opens a message, marks it Done with a note,
//      and exports CSV (formulas made harmless). Hostile text shows as plain text and never runs.
//   6. A store owner cannot open the inbox, in the browser or through the API.
//
// Setup: the e2e server (backend/scripts/e2e-server.ts) and `npm run dev` in the frontend, then:
//   node e2e/feedback.e2e.mjs        (WEB and API_ROOT point it at other ports)
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use test prefixes).
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const marker = `e2e-fb-${suffix}`
const password = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const visible = (locator) => locator.first().waitFor({ timeout: 15000 }).then(() => true, () => false)
/** Waits until the locator matches exactly n elements (a list reloads after a filter changes). */
async function countIs(locator, n) {
  for (let i = 0; i < 60; i++) {
    if ((await locator.count()) === n) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  let json = null
  try {
    json = t ? JSON.parse(t) : null
  } catch {
    json = t
  }
  return { status: res.status, json }
}
const e2e = (path, body) => fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())

async function owner(tag) {
  const email = `e2e-fb-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password, storeName: `E2E Feedback ${tag}`, storeSlug: `e2e-fb-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`register ${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  return { email, token, storeId: (await api('GET', '/users/me/stores', { token })).json[0].id }
}

const shop = await owner('owner')
const admin = await owner('admin')
await e2e('/__e2e/make-admin', { email: admin.email })
const demo = await owner('demo')
await e2e('/__e2e/make-demo-store', { storeId: demo.storeId, suffix: `fb-${suffix}` })
/** The admin's view of this run's feedback, newest first. */
const mine = async (extra = '') => (await api('GET', `/platform/feedback?q=${marker}&limit=100${extra}`, { token: admin.token })).json

const browser = await chromium.launch()
const problems = []
async function page(viewport = { width: 1280, height: 900 }) {
  const p = await (await browser.newContext({ viewport, acceptDownloads: true })).newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
async function signIn(p, email) {
  await p.goto(`${WEB}/login`)
  await p.getByLabel('Email').fill(email)
  await p.getByLabel('Password').fill(password)
  await p.getByRole('button', { name: /log in|sign in/i }).click()
  await p.waitForURL(/\/admin/)
}
/** Fills and sends the open form; returns the dialog. */
async function fillAndSend(p, { stars, type, message, email }) {
  const dialog = p.getByRole('dialog', { name: 'Send feedback' })
  await dialog.locator('label', { hasText: stars === 1 ? '1 star' : `${stars} stars` }).click()
  await dialog.getByText(type, { exact: true }).click()
  await dialog.getByLabel(/Your message/).fill(message)
  if (email) await dialog.getByLabel('Email (optional)').fill(email)
  await dialog.getByRole('button', { name: 'Send feedback' }).click()
  return dialog
}

// 1. The landing page, signed out.
{
  const p = await page()
  await p.goto(WEB)
  const open = p.getByRole('button', { name: 'Send feedback' })
  check('the landing page has a Send feedback button', await visible(open))
  await open.click()
  const dialog = p.getByRole('dialog', { name: 'Send feedback' })
  check('it opens the feedback form', await visible(dialog))
  check('the form says what is stored and who reads it', await visible(dialog.getByText(/Your IP address is not stored/)))
  await dialog.getByRole('button', { name: 'Send feedback' }).click()
  check('an empty form explains each missing field', (await visible(dialog.getByText('Choose from 1 to 5 stars.'))) && (await visible(dialog.getByText(/Write at least 10 characters/))))
  check('the first field to fix gets the focus', await p.evaluate(() => document.activeElement?.getAttribute('type') === 'radio'))
  await dialog.getByLabel(/Your message/).fill('too short')
  await dialog.getByLabel('Email (optional)').fill('not an email')
  await dialog.getByRole('button', { name: 'Send feedback' }).click()
  check('a short message and a bad email are explained', (await visible(dialog.getByText(/9 so far/))) && (await visible(dialog.getByText(/does not look like an email/))))
  await fillAndSend(p, { stars: 4, type: 'Idea', message: `${marker} landing: a bulk upload would save time`, email: 'tester@example.com' })
  check('a sent message gets a clear thank you', await visible(p.getByRole('dialog', { name: 'Thank you' })))
  const row = (await mine()).items.find((i) => i.message.includes('landing'))
  check('it is stored with the page and no account', row?.pagePath === '/' && row?.accountEmail === null && row?.contactEmail === 'tester@example.com' && row?.rating === 4, JSON.stringify(row ?? {}).slice(0, 120))
  check('the app version is sent', /^\d{8}\.[0-9a-z]+$/.test(row?.appVersion ?? ''), row?.appVersion)
  await p.context().close()

  const phone = await page({ width: 390, height: 844 })
  await phone.goto(WEB)
  await phone.getByRole('button', { name: 'Send feedback' }).click()
  const small = phone.getByRole('dialog', { name: 'Send feedback' })
  await visible(small)
  const fits = await phone.evaluate(() => {
    const d = document.querySelector('dialog[open]')
    const r = d?.getBoundingClientRect()
    return !!r && r.left >= 0 && r.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth
  })
  check('on a 390px phone the form fits the screen', fits)
  await phone.keyboard.press('Escape')
  check('Escape closes it', await small.isHidden())
  await phone.context().close()
}

// 1b. The shop directory and the contact page offer it too (Prompt 9 follow-up), at 1280 and 390 px.
for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  for (const path of ['/shop', '/contact']) {
    const p = await page(viewport)
    await p.goto(`${WEB}${path}`)
    const open = p.getByRole('button', { name: 'Send feedback' })
    const shown = await visible(open)
    const box = shown ? await open.first().boundingBox() : null
    check(`${viewport.width}px ${path}: a Send feedback button, at least 44px tall`, shown && !!box && box.height >= 43.5, box ? `${Math.round(box.height)}px` : 'missing')
    if (shown) await open.first().click()
    check(`${viewport.width}px ${path}: it opens the feedback form`, shown && (await visible(p.getByRole('dialog', { name: 'Send feedback' }))))
    await p.context().close()
  }
}

// 1c. On a phone the cookie notice floats over the bottom of the page. With a long shop list (answered
//     in the browser, so this does not depend on what earlier tests left), the button at the very
//     bottom of /shop must still scroll clear of the notice and work. It used to sit under it.
{
  const p = await page({ width: 390, height: 844 })
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `fake-${i}`, name: `Sample shop ${i + 1}`, slug: `sample-${i}`, logoUrl: null, themeColor: null, currency: 'PKR', description: 'A shop', category: null, productCount: 5, demo: false }))
  await p.route(/\/api\/v1\/stores(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ stores: many, total: many.length, limit: 24, offset: 0 }) }))
  await p.goto(`${WEB}/shop`)
  await p.getByText('Sample shop 12').waitFor({ timeout: 15000 }).catch(() => undefined)
  const notice = p.getByRole('complementary', { name: 'Cookies' })
  check('390px /shop: the cookie notice is showing for this check', await visible(notice))
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await p.waitForTimeout(300)
  const button = p.getByRole('button', { name: 'Send feedback' }).first()
  const uncovered = await button.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!hit && el.contains(hit)
  }).catch(() => false)
  check('390px /shop: at the bottom of a long list, the button is not under the cookie notice', uncovered)
  const opened = await button.click({ timeout: 5000 }).then(() => visible(p.getByRole('dialog', { name: 'Send feedback' })), () => false)
  check('390px /shop: and it opens the form', opened)
  await p.context().close()
}

// 2. The owner dashboard, signed in.
{
  const p = await page()
  await signIn(p, shop.email)
  await p.getByRole('button', { name: 'Send feedback' }).click()
  await fillAndSend(p, { stars: 2, type: 'Bug', message: `${marker} dashboard: the orders page was slow` })
  check('the dashboard header sends feedback', await visible(p.getByRole('dialog', { name: 'Thank you' })))
  const row = (await mine()).items.find((i) => i.message.includes('dashboard'))
  check('a signed-in sender is linked to their account', row?.accountEmail === shop.email && row?.pagePath.startsWith('/admin'), JSON.stringify(row ?? {}).slice(0, 120))

  // 6. The same owner cannot open the inbox.
  await p.goto(`${WEB}/admin/platform/feedback`)
  check('a store owner sees no inbox', await visible(p.getByText('Platform administrators only.')))
  check('and the API refuses them', (await api('GET', '/platform/feedback', { token: shop.token })).status === 403)
  await p.context().close()
}

// 3. A demo store, and a real store.
{
  const p = await page()
  await p.goto(`${WEB}/store/${demo.storeId}`)
  const open = p.getByRole('contentinfo').getByRole('button', { name: 'Send feedback' })
  check('a demo store has Send feedback in its footer', await visible(open))
  await open.click()
  await fillAndSend(p, { stars: 5, type: 'Praise', message: `${marker} demo store: checkout was easy` })
  check('the demo store sends feedback', await visible(p.getByRole('dialog', { name: 'Thank you' })))
  const row = (await mine()).items.find((i) => i.message.includes('demo store'))
  check('it records the store page', row?.pagePath === new URL(p.url()).pathname, row?.pagePath)

  await p.goto(`${WEB}/store/${shop.storeId}`)
  await visible(p.getByRole('contentinfo'))
  check("a real merchant's shop has no feedback button", (await p.getByRole('button', { name: 'Send feedback' }).count()) === 0)
  await p.context().close()
}

// 4. A failed send keeps the message.
{
  const p = await page()
  await p.goto(WEB)
  await p.route('**/api/v1/feedback', (route) => route.fulfill({ status: 503, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'Service unavailable', status: 503 }) }))
  await p.getByRole('button', { name: 'Send feedback' }).click()
  const dialog = await fillAndSend(p, { stars: 3, type: 'Confusing', message: `${marker} retry: the shipping page confused me` })
  check('a failed send shows a friendly error', await visible(dialog.getByRole('alert').filter({ hasText: /could not be sent/ })))
  check('and keeps what was typed', (await dialog.getByLabel(/Your message/).inputValue()).includes('retry: the shipping page'))
  await p.unroute('**/api/v1/feedback')
  await dialog.getByRole('button', { name: 'Send feedback' }).click()
  check('sending again works', await visible(p.getByRole('dialog', { name: 'Thank you' })))
  await p.context().close()
}

// 5. The admin inbox.
const hostile = `${marker} <img src=x onerror="window.__fbxss=1"> [click](javascript:alert(1))`
await api('POST', '/feedback', { body: { rating: 1, type: 'bug', message: hostile, pagePath: '/', appVersion: 'e2e' } })
await api('POST', '/feedback', { body: { rating: 2, type: 'confusing', message: `=HYPERLINK("http://evil.example.com","${marker}")`, pagePath: '/', appVersion: 'e2e' } })
{
  const p = await page()
  await signIn(p, admin.email)
  await p.goto(`${WEB}/admin/platform`)
  await p.getByRole('link', { name: 'Feedback inbox' }).click()
  await p.waitForURL(/\/admin\/platform\/feedback/)
  check('the platform page links to the inbox', await visible(p.getByRole('heading', { name: 'Feedback' })))
  check('it shows the totals and the average rating', (await visible(p.getByRole('region', { name: 'Feedback totals' }))) && (await visible(p.getByText('Average rating'))))

  await p.getByLabel('Search feedback').fill(marker)
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await p.waitForURL(new RegExp(`q=${marker}`))
  const list = p.getByRole('list', { name: 'Feedback messages' })
  await visible(list)
  check('search finds this run\'s messages', await countIs(list.getByRole('listitem'), 6), String(await list.getByRole('listitem').count()))
  check('hostile text shows as plain text', await visible(list.getByText('<img src=x onerror=', { exact: false })))
  check('and never runs', (await p.evaluate(() => window.__fbxss)) === undefined && (await list.locator('img').count()) === 0)

  await p.getByLabel('Type').selectOption('bug')
  await p.waitForURL(/type=bug/)
  await visible(list)
  check('filtering by type works', await countIs(list.getByRole('listitem'), 2))
  await p.getByLabel('Rating').selectOption('2')
  await p.waitForURL(/rating=2/)
  check('filtering by rating works', (await countIs(list.getByRole('listitem'), 1)) && (await visible(list.getByText(/dashboard: the orders page/))))

  await list.getByRole('link', { name: /^Open/ }).first().click()
  await p.waitForURL(/\/admin\/platform\/feedback\/[^/?]+$/)
  check('a message opens in full', await visible(p.getByText(/dashboard: the orders page was slow/)))
  check('it shows the account and the page', (await visible(p.getByText(shop.email))) && (await visible(p.getByText(/^\/admin/))))
  await p.getByLabel('Status').selectOption('done')
  await p.getByLabel(/Admin note/).fill('Fixed the slow query')
  await p.getByRole('button', { name: 'Save' }).click()
  check('marking it Done with a note is saved', await visible(p.getByText('Saved.')))
  const saved = (await mine('&status=done')).items
  check('the API shows it Done with the note', saved.length === 1 && saved[0].adminNote === 'Fixed the slow query')

  await p.getByRole('link', { name: 'Back to Feedback inbox' }).click()
  await p.getByLabel('Search feedback').fill(marker)
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await p.waitForURL(new RegExp(`q=${marker}`))
  // Straight after the search, on purpose: a filter changed at once must keep the search.
  await p.getByLabel('Status').selectOption('done')
  await p.waitForURL(/status=done/)
  check('a filter changed right after a search keeps the search', p.url().includes(`q=${marker}`), p.url().replace(WEB, ''))
  check('filtering by status shows it',await countIs(list.getByRole('listitem'), 1), `${await list.getByRole('listitem').count()} shown at ${p.url().replace(WEB, '')}`)

  await p.getByRole('button', { name: 'Clear filters' }).click()
  await p.getByLabel('Search feedback').fill(marker)
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await p.waitForURL(new RegExp(`q=${marker}`))
  const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export CSV' }).click()])
  const csv = await readFile(await download.path(), 'utf8')
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n')
  check('Export CSV downloads a file', /^zyro-feedback-\d{4}-\d{2}-\d{2}\.csv$/.test(download.suggestedFilename()) && lines[0].startsWith('Sent (UTC),Rating,Type,Status,Message'))
  check('with this run\'s messages', lines.length === 7, String(lines.length))
  check('formulas are made harmless', csv.includes(`"'=HYPERLINK(""http://evil.example.com"",""${marker}"")"`) && !/,=HYPERLINK/.test(csv))
  await p.context().close()
}

await browser.close()
check('no page errors', problems.length === 0, problems.slice(0, 3).join(' | '))
console.log(failures ? `\n${failures} check(s) failed` : '\nAll feedback checks passed')
process.exit(failures ? 1 : 0)
