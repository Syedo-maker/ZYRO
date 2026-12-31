// Emails to customers in a real browser: a shopper agrees at checkout, the owner writes, tests and sends an email, the
// shopper gets it, orders, and stops the next one.
// Run: WEB=... API_ROOT=... node e2e/campaigns.e2e.mjs, then backend/scripts/cleanup-test-data.ts.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { confirmLink, emailTo } from './openShop.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const suffix = Date.now().toString(36)
const slug = `e2e-campaigns-${suffix}`
const mail = (who) => `e2e-${who}-${suffix}@mail.zyro-tests.pk`
const email = mail('campaigns')
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const api = async (method, path, token, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return res.json().catch(() => null)
}

const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Mug House', storeSlug: slug, currency: 'PKR' })
const id = (await api('GET', '/users/me/stores', token))[0].id
await api('PATCH', `/stores/${id}/payments/settings`, token, { codEnabled: true })
const mug = (await api('POST', `/stores/${id}/products`, token, { title: 'Clay Mug', price: 1000, stock: 50, category: 'Home' })).id
await api('POST', `/stores/${id}/discount-codes`, token, { code: 'EID20', type: 'percentage', value: 20 })

const browser = await chromium.launch()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }) : null)
try {
  const problems = []
  const open = async (width, height) => {
    const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    return page
  }
  const page = await open(1440, 900)
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('password123')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL('**/admin/**')
  // Only a shop whose owner confirmed their address may send.
  await page.goto(await confirmLink(email))
  await page.getByRole('button', { name: 'Confirm email' }).click()
  await page.getByText(`${email} is confirmed.`).waitFor()

  // Nobody has agreed yet.
  await page.goto(`${WEB}/admin/marketing/emails`)
  await page.getByRole('heading', { name: 'Bring customers back' }).waitFor()
  await shot(page, 'empty')
  await page.getByRole('link', { name: 'Write email' }).click()
  await page.getByText(/Nobody here has agreed/).waitFor()
  check('write: with nobody to write to, Send is off and the page says why', await page.getByRole('button', { name: 'Send', exact: true }).isDisabled())

  // A shopper orders and ticks the box; another does not.
  const buy = async (who, phone, agree) => {
    const buyer = await open(1280, 900)
    await buyer.goto(`${WEB}/store/${slug}/products/${mug}`)
    await buyer.getByRole('button', { name: 'Add to cart' }).first().click()
    await buyer.waitForTimeout(600)
    await buyer.goto(`${WEB}/store/${slug}/checkout`)
    const box = buyer.getByLabel('Email me offers from Mug House')
    await buyer.getByLabel('Full name').fill('Sana Malik')
    if (agree) check('checkout: no box until there is an email address', (await box.count()) === 0)
    await buyer.getByLabel('Phone number').fill(phone)
    await buyer.getByLabel('Address', { exact: true }).fill('House 1, Street 2')
    await buyer.getByLabel('City').fill('Lahore')
    await buyer.getByLabel('Email (optional)').fill(who)
    if (agree) {
      check('checkout: the box starts empty', !(await box.isChecked()))
      await box.check()
      await shot(buyer, 'checkout')
    }
    await buyer.getByText('Cash on delivery').click()
  await buyer.getByRole('button', { name: 'Place order' }).click()
    await buyer.waitForURL('**/checkout/placed**')
    return buyer
  }
  const buyer = await buy(mail('sana'), '03001234567', true)
  await buy(mail('omar'), '03007654321', false)

  await page.goto(`${WEB}/admin/marketing/emails/new`)
  await page.getByText(/emails left this month/).waitFor()
  check('write: only the one who agreed is counted', (await page.getByLabel('To', { exact: true }).innerText()).includes('Everyone who agreed (1)'))
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  check('write: an empty email cannot be sent', (await page.getByRole('dialog').count()) === 0)
  await page.getByLabel('Subject').fill('Eid is here')
  await page.getByLabel('Message').fill('New mugs are in.\n\nCome and see <them>.')
  await page.getByLabel('Discount code').selectOption({ index: 1 })
  const preview = page.frameLocator('iframe[title="How the email looks"]')
  await preview.getByText('EID20').waitFor()
  check('write: the preview shows the words as typed', await preview.getByText('Come and see <them>.').isVisible())
  await page.waitForTimeout(400)
  await shot(page, 'write')
  await page.getByRole('button', { name: 'Send me a test' }).click()
  await page.getByText(`Test sent to ${email}`).first().waitFor()
  check('test: it is saved first and has its own address', /emails\/(?!new)\w+$/.test(page.url()), page.url())
  check('test: goes to the owner', Boolean(await emailTo(email, /New mugs are in/)))

  await page.getByRole('button', { name: 'Send', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Send to 1 customer?' }).waitFor()
  await shot(page, 'confirm')
  await dialog.getByRole('button', { name: 'Send now' }).click()
  await page.getByRole('region', { name: 'Results' }).waitFor()
  const link = await emailTo(mail('sana'), /https?:\/\/\S+\/unsubscribe\S+/)
  check('send: it reaches the shopper, with a link that stops it', Boolean(link))
  const other = await fetch(`${requiredAddress('API_ROOT')}/__e2e/last-email?to=${encodeURIComponent(mail('omar'))}`)
  check('send: it does not reach the one who did not agree', !other.ok || !(await other.text()).includes('New mugs are in'))

  // The shopper comes back and orders within the week.
  await buyer.goto(`${WEB}/store/${slug}/products/${mug}`)
  await buyer.getByRole('button', { name: 'Add to cart' }).first().click()
  await buyer.waitForTimeout(600)
  await buyer.goto(`${WEB}/store/${slug}/checkout`)
  await buyer.getByLabel('City').waitFor()
  if (!(await buyer.getByLabel('City').inputValue())) {
    for (const [label, text] of [['Full name', 'Sana Malik'], ['Phone number', '03001234567'], ['City', 'Lahore'], ['Email (optional)', mail('sana')]]) await buyer.getByLabel(label).fill(text)
    await buyer.getByLabel('Address', { exact: true }).fill('House 1, Street 2')
  }
  await buyer.getByText('Cash on delivery').click()
  await buyer.getByRole('button', { name: 'Place order' }).click()
  await buyer.waitForURL('**/checkout/placed**')
  await page.reload()
  await page.getByText('1 order from its readers in the 7 days after').waitFor()
  check('results: the order after the email is counted', true)
  await page.waitForTimeout(700)
  await shot(page, 'sent')
  await page.goto(`${WEB}/admin/marketing/emails`)
  await page.getByText('1 order from 1 sent').waitFor()
  await shot(page, 'list')

  // Stopping them.
  await buyer.goto(link.replace(/^https?:\/\/[^/]+/, WEB))
  await buyer.getByRole('button', { name: 'Stop these emails' }).click()
  await buyer.getByText('You will not get offers or cart reminders from Mug House.').waitFor()
  await shot(buyer, 'stopped')
  await page.goto(`${WEB}/admin/customers`)
  await page.getByText('Sana Malik').first().click()
  await page.getByText('Stopped emails about offers').waitFor()
  await page.getByRole('button', { name: 'Edit customer' }).click()
  check('customer: the shop cannot start them again', (await page.getByRole('dialog').getByRole('checkbox').count()) === 0)
  await shot(page, 'customer')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${WEB}/admin/marketing/emails/new`)
  await page.getByText(/Nobody here has agreed/).waitFor()
  await page.waitForTimeout(700)
  await shot(page, 'phone-write')
  check('phone: the page fits', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  check('no page errors', problems.length === 0, problems.join('; '))
} finally {
  await browser.close()
}
console.log(failures ? `${failures} failed` : 'All passed')
process.exit(failures ? 1 : 0)
