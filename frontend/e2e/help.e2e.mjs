// The help centre and the contact page in a real browser.
//
// 1. The guides open, the search finds one by the words people use and keeps them in the address.
// 2. A guide shows its dashboard button only to an owner, and every such button opens a real page.
// 3. A question and a report reach the platform's inbox; an empty form says what is missing.
// 4. A shop's policies page leads to a report that already names the shop.
//
// Run: like the other browser tests (the e2e server and a build). Afterwards run scripts/cleanup-test-data.ts.
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API_ROOT = requiredAddress('API_ROOT')
const API = `${API_ROOT}/api/v1`
const suffix = Date.now().toString(36)
const password = 'password123'
let failures = 0
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`)
  if (!ok) failures++
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const browser = await chromium.launch()
const errors = []
async function open(viewport = { width: 1280, height: 800 }) {
  const page = await (await browser.newContext({ viewport, locale: 'en-US' })).newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  return page
}

try {
  // 1. The guides, as a visitor on a phone.
  const p = await open({ width: 390, height: 844 })
  await p.goto(`${WEB}/help`)
  await p.getByRole('heading', { level: 1 }).waitFor()
  const all = await p.locator('main a[href^="/help/"]').count()
  check('every guide is listed', all >= 12, String(all))
  await p.getByLabel('Search the guides').fill('refund')
  await p.waitForURL('**/help?q=refund')
  const first = p.locator('main a[href^="/help/"]').first()
  check('searching "refund" shows fewer guides', (await p.locator('main a[href^="/help/"]').count()) < all)
  await p.getByRole('link', { name: 'Take a return or give a refund' }).click()
  await p.getByRole('heading', { level: 1, name: 'Take a return or give a refund' }).waitFor()
  check('a guide opens with its steps', (await p.locator('main ol > li').count()) >= 3)
  check('a visitor gets no dashboard button', (await p.locator('main a[href^="/admin"]').count()) === 0)
  await p.goBack()
  check('going back keeps the search', (await p.getByLabel('Search the guides').inputValue()) === 'refund' && (await first.isVisible()))
  await p.getByLabel('Search the guides').fill('zebra')
  check('a search that finds nothing says so', await p.getByText('No guide has those words').isVisible())
  check('no sideways scrolling', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
  await p.goto(`${WEB}/help/no-such-guide`)
  check('an unknown guide is a page not found', await p.getByRole('heading', { level: 1 }).innerText().then((t) => /not found|does not exist|no page|find/i.test(t)))

  // 2. As an owner.
  const email = `e2e-help-${suffix}@example.com`
  const slug = `e2e-help-${suffix}`
  const reg = await api('POST', '/auth/register', { body: { email, password, storeName: `E2E Help ${suffix}`, storeSlug: slug, currency: 'PKR' } })
  check('setup: a shop', reg.status === 201)
  const o = await open()
  await o.goto(`${WEB}/login`)
  await o.getByLabel('Email').fill(email)
  await o.getByLabel('Password').fill(password)
  await o.getByRole('button', { name: 'Log in' }).click()
  await o.waitForURL('**/admin/**')
  await o.goto(`${WEB}/help`)
  await o.getByRole('heading', { level: 1 }).waitFor()
  const guides = await o.locator('main a[href^="/help/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
  const seen = new Set()
  for (const g of guides) {
    await o.goto(WEB + g)
    await o.getByRole('button', { name: /account/i }).first().waitFor()
    const button = o.locator('main a[href^="/admin"]')
    if ((await button.count()) === 0) continue
    const to = await button.getAttribute('href')
    if (seen.has(to)) continue
    seen.add(to)
    await button.click()
    await o.waitForURL(`**${to}`)
    await o.locator('main h1').first().waitFor()
    check(`${g} opens ${to}`, !/not found/i.test(await o.locator('main h1').first().innerText()))
  }
  check('an owner gets the buttons', seen.size >= 10, String(seen.size))

  // 3. Writing to ZYRO.
  await o.goto(`${WEB}/contact`)
  await o.getByLabel('Your message').waitFor()
  check('the email of the account is filled in', (await o.getByLabel('Your email, for our answer').inputValue()) === email)
  await o.getByRole('button', { name: 'Send', exact: true }).click()
  check('an empty message is explained', await o.getByText('Tell us a little more.').isVisible())
  check('and the cursor is in it', await o.getByLabel('Your message').evaluate((el) => el === document.activeElement))
  await o.getByLabel('Your message').fill(`How do I change my plan? ${suffix}`)
  await o.getByRole('button', { name: 'Send', exact: true }).click()
  await o.getByText('Sent.', { exact: true }).waitFor()
  check('it says where the answer goes', (await o.locator('main').innerText()).includes(email))

  // 4. From the shop to a report.
  const v = await open({ width: 390, height: 844 })
  await v.goto(`${WEB}/store/${slug}/policies`)
  await v.getByRole('link', { name: 'Report this shop to ZYRO' }).click()
  await v.getByLabel('What is wrong?').fill(`It sells copies of my work ${suffix}`)
  check('the report names the shop', (await v.getByLabel('The shop’s name or link').inputValue()) === slug)
  await v.getByLabel('Your email, for our answer').fill('nobody')
  await v.getByRole('button', { name: 'Send', exact: true }).click()
  check('a wrong email is explained', await v.getByText('Enter an email address we can answer to.').isVisible())
  await v.getByLabel('Your email, for our answer').fill(`e2e-help-reporter-${suffix}@example.com`)
  await v.getByRole('button', { name: 'Send', exact: true }).click()
  await v.getByText('Sent.', { exact: true }).waitFor()

  // The inbox.
  await fetch(`${API_ROOT}/__e2e/make-admin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
  await o.goto(`${WEB}/admin/platform/feedback?q=${suffix}`)
  const list = o.getByRole('list', { name: 'Messages' })
  await list.waitFor()
  const text = await list.innerText()
  check('both are in the inbox, as a question and a report', /Question/.test(text) && /Report/.test(text) && text.includes(`Shop: ${slug}`))
  check('neither shows stars', (await list.getByRole('img').count()) === 0)
  await list.getByRole('link', { name: /Open/ }).first().click()
  await o.getByRole('heading', { level: 1 }).waitFor()
  await o.getByText('Reply to', { exact: true }).waitFor()
  check('the answer starts from the message', (await o.locator(`main a[href^="mailto:"]`).count()) === 1)
} catch (err) {
  check('browser journey', false, err.message.split('\n')[0])
} finally {
  await browser.close()
}
check('no page errors', errors.length === 0, errors.join(' | '))
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
