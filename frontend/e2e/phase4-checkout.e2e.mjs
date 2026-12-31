// Checkout, delivery and tax, start to finish (launch plan, phase 4): an owner says where the shop delivers,
// for how much and how fast, and what tax its prices hold; shoppers see that before they buy, check out on
// one page, are told plainly when the shop does not deliver to them or a price has changed, and find their
// address again next time.
//
// Setup: the backend (npm run dev or the e2e server) and the frontend, then:
//   WEB=... API_ROOT=... node e2e/phase4-checkout.e2e.mjs
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { fillDelivery } from './delivery.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const slug = `e2e-checkout-${suffix}`
const email = `e2e-checkout-${suffix}@example.com`
const password = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const api = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}
const seen = (locator) => locator.waitFor().then(() => true, () => false)
const flat = (s) => s.replace(/\s+/g, ' ')

const reg = await api('POST', '/auth/register', { body: { email, password, storeName: `E2E Checkout ${suffix}`, storeSlug: slug, currency: 'PKR' } })
check('setup: a new shop', reg.status === 201, String(reg.status))
const token = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token })).json[0].id
const S = `/stores/${storeId}`
const product = { title: 'Clay Pot', actualPrice: 1000, stock: 20, category: 'Kitchen' }
const potId = (await api('POST', `${S}/products`, { token, body: product })).json.id
await api('PATCH', `${S}/payments/settings`, { token, body: { codEnabled: true, bankTransferEnabled: true, bankAccountName: 'E2E Checkout', bankAccountNumber: 'PK00CHECKOUT1', bankName: 'Test Bank' } })
const latest = async () => (await api('GET', `${S}/orders?limit=1`, { token })).json.data[0]

const browser = await chromium.launch()
const problems = []
const open = async (width = 1280) => {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => problems.push(e.message))
  return page
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const toCheckout = async (p) => {
  await p.goto(`${WEB}/store/${slug}/products/${potId}`)
  await p.getByRole('button', { name: 'Add to cart' }).first().click()
  await p.getByRole('link', { name: /^Cart, 1 item/ }).waitFor()
  await p.goto(`${WEB}/store/${slug}/checkout`)
  await p.getByRole('heading', { name: 'Checkout' }).waitFor()
  // Where cards are set up too, paying on delivery is a choice.
  await p.getByRole('radio', { name: /Cash on delivery/ }).click()
}
const summary = (p) => p.getByRole('complementary', { name: 'Order summary' })
const place = (p) => p.getByRole('button', { name: 'Place order' })

try {
  // ---- The owner: where the shop delivers, and its tax
  const owner = await open()
  await owner.goto(`${WEB}/login`)
  await owner.getByLabel('Email').fill(email)
  await owner.getByLabel('Password').fill(password)
  await owner.getByRole('button', { name: /log in/i }).click()
  await owner.waitForURL('**/admin/**')
  await owner.goto(`${WEB}/admin/shipping`)
  await owner.getByRole('button', { name: 'Add delivery area' }).click()
  await owner.getByLabel('Name shoppers see').fill('Standard')
  await owner.getByLabel('Delivers to').selectOption('some')
  await owner.getByRole('button', { name: 'Save delivery area' }).waitFor()
  await owner.getByLabel('Price', { exact: true }).fill('150')
  await owner.getByRole('button', { name: 'Save delivery area' }).click()
  check('an area for named cities needs at least one', await seen(owner.getByText('Add at least one city, or choose every city.')))
  await owner.getByLabel('Cities').fill('Lahore, Karachi')
  await owner.getByLabel('Cities').press('Enter')
  await owner.getByLabel('Cities').fill('Multan')
  await owner.getByLabel('Free for orders from (optional)').fill('3000')
  await owner.getByLabel('Days, at least (optional)').fill('1')
  await owner.getByLabel('Days, at most (optional)').fill('2')
  await owner.getByRole('button', { name: 'Save delivery area' }).click()
  const area = owner.getByRole('listitem').filter({ hasText: 'Standard' })
  await area.waitFor()
  check('the area is listed with its cities (the one still being typed too), days, price and free limit', /Lahore, Karachi, Multan\. 1 to 2 days.*Rs 150.*Free from Rs 3,000/.test(flat(await area.innerText())), flat(await area.innerText()))
  check('the owner is told other cities cannot order', await owner.getByText('Shoppers in other cities cannot order.').isVisible())
  await api('POST', `${S}/shipping-zones`, { token, body: { name: 'Same day', cities: ['Lahore'], rateAmount: 400, minDays: 0, maxDays: 0 } })
  await owner.goto(`${WEB}/admin/settings`)
  await owner.getByLabel('Tax rate (%)').fill('10')
  await owner.getByLabel('Your prices').selectOption('included')
  await owner.getByRole('button', { name: 'Save', exact: true }).click()
  check('the tax is saved', await seen(owner.getByText('Settings saved').first()))

  // ---- Before buying
  const guest = await open()
  await guest.goto(`${WEB}/store/${storeId}/products/${potId}`)
  await guest.waitForURL(`**/store/${slug}/products/${potId}`)
  check('an old address with the shop id turns into the shop name', true)
  check('the product page says what delivery costs and how long it takes', await seen(guest.getByText(/Delivery from Rs\s150, same day to 2 days\./)))
  await toCheckout(guest)

  // ---- One page, checked when the button is pressed
  await place(guest).click()
  check('pressing the button with nothing filled in names each missing field', (await guest.getByText('Enter your name').isVisible()) && (await guest.getByText('Enter a phone number').isVisible()) && (await guest.getByText('Enter your address').isVisible()) && (await guest.getByText('Enter your city', { exact: true }).first().isVisible()))
  check('and puts the cursor in the first', (await guest.evaluate(() => document.activeElement?.id)) === 'd-name')
  await fillDelivery(guest, { city: 'Quetta', phone: '0300 12345' })
  check('a city the shop does not deliver to is said at once', await seen(guest.getByText(`E2E Checkout ${suffix} does not deliver to Quetta`)))
  await place(guest).click()
  check('a phone number with digits missing is refused', await seen(guest.getByText('Enter a number like 0300 1234567')))
  await fillDelivery(guest, { city: 'lahore' })
  await guest.getByRole('radio', { name: /Same day/ }).waitFor()
  check('a city written in small letters is still found, with both ways to deliver there', (await guest.getByRole('radio', { name: /Standard/ }).isChecked()) && /1,150/.test(await summary(guest).innerText()))
  await guest.getByRole('radio', { name: /Same day/ }).click()
  await summary(guest).getByText(/Rs\s1,400/).waitFor()
  const text = flat(await summary(guest).innerText())
  check('the total follows the choice, and the tax is shown as included, not added', /Delivery, same day Rs 400/.test(text) && /Tax included Rs 9\d/.test(text), text)
  await guest.getByRole('link', { name: 'Log in', exact: true }).last().click()
  await guest.getByRole('heading', { name: /log in/i }).waitFor()
  await guest.goBack()
  check('going to log in and back keeps what was typed', (await guest.getByLabel('Full name').inputValue()) === 'Ayesha Khan' && (await guest.getByLabel('Address', { exact: true }).inputValue()) === '12 Mall Road')
  await guest.getByRole('radio', { name: /Cash on delivery/ }).click()
  await guest.getByRole('radio', { name: /Same day/ }).click()
  await summary(guest).getByText(/Rs\s1,400/).waitFor()

  // ---- The price changes while the shopper is typing
  await api('PUT', `${S}/products/${potId}`, { token, body: { ...product, actualPrice: 1200 } })
  await place(guest).click()
  check('a price that changed meanwhile is told, and nothing is ordered', (await seen(summary(guest).getByText(/The total is now Rs\s1,600\./))) && (await latest()) === undefined)
  await place(guest).click()
  await guest.waitForURL('**/checkout/placed**')
  check('the order goes through at the new total, with what to pay and when it comes', (await seen(guest.getByText(/Pay the courier Rs\s1,600 in cash/))) && (await seen(guest.getByText(/Delivery: same day\./))))
  const first = await latest()
  check('the order keeps the delivery chosen and its tax', first.shippingMethod === 'Same day' && first.shippingAmount === 400 && first.total === 1600 && first.taxIncluded === true, JSON.stringify([first.shippingMethod, first.total]))
  await owner.goto(`${WEB}/admin/orders/${first.id}`)
  check('the owner sees both on the order', (await seen(owner.getByText('Delivery (Same day, same day)'))) && (await owner.getByText('Tax included').isVisible()))

  // ---- A shopper with an account, on a phone
  const phone = await open(360)
  const shopper = `e2e-checkout-shopper-${suffix}@example.com`
  await api('POST', '/auth/register-customer', { body: { email: shopper, password, name: 'Bilal Ahmed' } })
  await phone.goto(`${WEB}/store/${slug}/account/login`)
  await phone.getByLabel('Email').fill(shopper)
  await phone.getByLabel('Password').fill(password)
  await phone.getByRole('button', { name: /^log in/i }).click()
  await phone.waitForURL('**/account')
  await toCheckout(phone)
  check('a signed-in shopper finds their email filled in', (await phone.getByLabel('Email (optional)').inputValue()) === shopper)
  await fillDelivery(phone, { name: 'Bilal Ahmed', city: 'Karachi' })
  await phone.getByRole('radio', { name: /Bank or wallet transfer/ }).click()
  await summary(phone).getByText(/Rs\s1,350/).waitFor()
  check('one way to deliver is not a question', (await phone.getByRole('radio', { name: /Standard/ }).count()) === 0)
  check('checkout fits a small phone', (await wide(phone)) === 0)
  await place(phone).click()
  await phone.waitForURL('**/checkout/placed**')
  check('a transfer shows how much to send and to which account', (await seen(phone.getByText(/Send Rs\s1,350, then upload your receipt/))) && (await seen(phone.getByText('PK00CHECKOUT1'))) && (await wide(phone)) === 0)
  await toCheckout(phone)
  const address = phone.getByRole('radio', { name: /Bilal Ahmed.*12 Mall Road, Karachi/ })
  check('next time the address is there and chosen, with no form to fill', (await seen(address)) && (await address.isChecked()) && (await phone.getByLabel('Full name').count()) === 0)
  await phone.getByRole('radio', { name: 'Another address' }).click()
  check('another address opens the form again', await seen(phone.getByLabel('Full name')))
  await address.click()
  await summary(phone).getByText(/Rs\s1,350/).waitFor()
  await place(phone).click()
  await phone.waitForURL('**/checkout/placed**')
  check('two presses and the second order is placed', (await latest()).shippingAddress.city === 'Karachi')
  await phone.goto(`${WEB}/store/${slug}/account`)
  await phone.getByRole('button', { name: 'Delete the address 12 Mall Road' }).click()
  await phone.getByRole('heading', { name: 'Your addresses' }).waitFor({ state: 'detached' })
  check('an address can be deleted from the account', true)
  check('no page errors along the way', problems.length === 0, problems.join(' | '))
} catch (e) {
  failures += 1
  console.log('FAIL  the journey stopped:', e.message.split('\n').slice(0, 4).join(' '))
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
