// Setting a shop up, and one's own account (launch plan, phase 8): a new owner signs up, sees what is left,
// and opens the shop; shoppers see a closed shop as closed and an open one as open; people confirm and change
// their email and password; and the orders someone placed as a guest join their account once the email is
// confirmed, never before.
//
// Setup: the e2e server (it keeps the emails it would send) and the frontend, then:
//   WEB=... API_ROOT=... node e2e/phase8-setup.e2e.mjs
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'
import { fillDelivery } from './delivery.mjs'
import { confirmLink } from './openShop.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const slug = `e2e-setup-${suffix}`
const email = `e2e-setup-${suffix}@example.com`
const buyer = `e2e-setup-buyer-${suffix}@example.com`
const password = 'password123'
const name = `E2E Setup ${suffix}`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const seen = (locator) => locator.waitFor().then(() => true, () => false)

const browser = await chromium.launch()
const problems = []
const open = async (width = 1280) => {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => problems.push(e.message))
  return page
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const closedText = 'This shop is closed right now.'

try {
  // ---- A new owner
  const owner = await open()
  await owner.goto(`${WEB}/register`)
  await owner.getByLabel('Email').fill(email)
  await owner.getByLabel('Password', { exact: true }).fill(password)
  await owner.getByLabel('Shop name').fill(name)
  await owner.getByRole('button', { name: 'Change', exact: true }).click()
  await owner.getByLabel('Shop link').fill(slug)
  await owner.getByRole('button', { name: 'Create shop' }).click()
  const guide = owner.getByRole('region', { name: 'Set up your shop' })
  check('sign-up leads to the steps for setting the shop up', await seen(guide))
  const steps = guide.getByRole('listitem')
  check('there are four of them', (await steps.count()) === 4, String(await steps.count()))
  check('the shop cannot be opened yet', await guide.getByRole('button', { name: 'Open shop' }).isDisabled())
  check('nothing else is on the page', (await owner.getByRole('region').count()) === 1)

  // ---- What others see until then
  const shopper = await open(390)
  await shopper.goto(`${WEB}/store/${slug}`)
  check('a visitor sees that the shop is closed', await seen(shopper.getByText(closedText)))
  check('it fits a phone', (await wide(shopper)) <= 0)
  await shopper.goto(`${WEB}/store/${slug}/products`)
  check('its other pages say so too', await seen(shopper.getByText(closedText)))
  await owner.goto(`${WEB}/store/${slug}`)
  check('its owner sees the shop, and that it is closed', await seen(owner.getByText('Your shop is closed. Only your team can see it.')))

  // ---- The steps
  await owner.goto(`${WEB}/admin/categories`)
  await owner.getByLabel('New category').fill('Kitchen')
  await owner.getByRole('button', { name: 'Add category' }).click()
  await owner.getByRole('row').filter({ hasText: 'Kitchen' }).waitFor()
  await owner.goto(`${WEB}/admin/dashboard`)
  await guide.getByRole('link', { name: 'Add a product' }).click()
  await owner.getByLabel('Title', { exact: true }).fill('Clay Pot')
  await owner.getByLabel('Category', { exact: true }).selectOption({ label: 'Kitchen' })
  await owner.getByLabel('Price (MRP)').fill('1000')
  await owner.getByLabel('Stock', { exact: true }).fill('10')
  await owner.getByRole('button', { name: /^(Save|Create)/ }).click()
  await owner.waitForURL('**/admin/products')

  await owner.goto(`${WEB}/admin/dashboard`)
  check('a finished step is ticked', await seen(guide.getByRole('link', { name: 'Add a product (done)' })))
  await guide.getByRole('link', { name: /Choose how customers pay/ }).click()
  check('the payment step opens the ways to pay', await seen(owner.getByRole('heading', { name: 'Ways to pay', level: 1 })))
  await owner.getByRole('checkbox', { name: 'Cash on delivery' }).check()
  // Leaving with something unsaved asks first; staying keeps the change.
  let asked = ''
  owner.once('dialog', (d) => { asked = d.message(); void d.dismiss() })
  await owner.getByRole('link', { name: 'Customers', exact: true }).click()
  check('leaving with unsaved changes asks first, and Cancel stays', asked === 'Leave without saving your changes?' && owner.url().endsWith('/settings/ways-to-pay'), `${asked} ${owner.url()}`)
  await owner.getByRole('button', { name: 'Save', exact: true }).click()
  check('the ways to pay are saved', await seen(owner.getByText('Ways to pay saved').first()))
  check('and the save bar is gone', (await owner.getByRole('region', { name: 'Unsaved changes' }).count()) === 0)

  await owner.goto(`${WEB}/admin/account`)
  check('the account page says the email is not confirmed', await seen(owner.getByText('Not confirmed. Open the link we sent you.')))
  await owner.getByRole('button', { name: 'Send it again' }).click()
  check('the link can be sent again', await seen(owner.getByText(`We sent a link to ${email}`).first()))
  await owner.goto(await confirmLink(email))
  await owner.getByRole('button', { name: 'Confirm email' }).click()
  check('the link confirms the email', await seen(owner.getByText(`${email} is confirmed.`)))
  await owner.getByRole('link', { name: 'Continue' }).click()
  await guide.getByRole('button', { name: 'Open shop' }).click()
  check('the shop opens without a delivery price', await seen(owner.getByText('Your shop is open').first()))
  check('the steps give way to the usual Home', (await seen(owner.getByRole('region', { name: 'To do' }))) && (await guide.count()) === 0)

  await shopper.goto(`${WEB}/store/${slug}/products`)
  check('visitors can shop', await seen(shopper.getByRole('link', { name: /Clay Pot/ }).first()))

  // ---- A guest buys, then makes an account with the same email
  await shopper.getByRole('link', { name: /Clay Pot/ }).first().click()
  await shopper.getByRole('button', { name: 'Add to cart' }).first().click()
  await shopper.getByRole('link', { name: /^Cart, 1 item/ }).waitFor()
  await shopper.goto(`${WEB}/store/${slug}/checkout`)
  await shopper.getByRole('radio', { name: /Cash on delivery/ }).click()
  await fillDelivery(shopper, { name: 'Ayesha Khan', email: buyer })
  await shopper.getByRole('button', { name: 'Place order' }).click()
  await shopper.waitForURL('**/checkout/placed**')

  await shopper.goto(`${WEB}/store/${slug}/account/register`)
  await shopper.getByLabel('Name (optional)').fill('Ayesha')
  await shopper.getByLabel('Email').fill(buyer)
  await shopper.getByLabel('Password (at least 8 characters)').fill(password)
  await shopper.getByRole('button', { name: 'Create account' }).click()
  check('the earlier order is not shown to an unconfirmed account', await seen(shopper.getByText(`You have no orders at ${name} yet.`)))
  await shopper.goto(await confirmLink(buyer))
  await shopper.getByRole('button', { name: 'Confirm email' }).click()
  await shopper.getByRole('link', { name: 'Go to the shop' }).click()
  await shopper.getByRole('heading', { name }).first().waitFor()
  await shopper.goto(`${WEB}/store/${slug}/account`)
  check('and is there once the email is confirmed', await seen(shopper.getByRole('link', { name: /Clay Pot/ })))
  check('the account page fits a phone', (await wide(shopper)) <= 0)

  // ---- The shopper's own details
  const dialog = shopper.getByRole('dialog')
  await shopper.getByRole('button', { name: 'Change name' }).click()
  await dialog.getByLabel('Name').fill('Ayesha Khan')
  await dialog.getByRole('button', { name: 'Save name' }).click()
  check('the name changes', await seen(shopper.getByText('Ayesha Khan').first()))
  await shopper.getByRole('button', { name: 'Change password' }).click()
  await dialog.getByLabel('Current password').fill('not-the-password')
  await dialog.getByLabel(/New password/).fill('password456')
  await dialog.getByRole('button', { name: 'Change password' }).click()
  check('a wrong password is refused in plain words', await seen(dialog.getByText('That is not your current password.', { exact: true })))
  await dialog.getByLabel('Current password').fill(password)
  await dialog.getByRole('button', { name: 'Change password' }).click()
  check('the password changes', await seen(shopper.getByText('Password changed').first()))
  await shopper.reload()
  check('and this browser stays logged in', await seen(shopper.getByText('Ayesha Khan').first()))
  const moved = `e2e-setup-moved-${suffix}@example.com`
  await shopper.getByRole('button', { name: 'Change email' }).click()
  await dialog.getByLabel('New email').fill(moved)
  await dialog.getByLabel('Your password').fill('password456')
  await dialog.getByRole('button', { name: 'Send link' }).click()
  check('a new email waits for its link', await seen(shopper.getByText(`Open the link we sent to ${moved} to change it.`)))
  await shopper.goto(await confirmLink(moved))
  await shopper.getByRole('button', { name: 'Confirm email' }).click()
  await shopper.getByText(`${moved} is confirmed.`).waitFor()
  await shopper.goto(`${WEB}/store/${slug}/account`)
  check('and is used from then on', await seen(shopper.getByText(moved).first()))
  check('with the order still there', await seen(shopper.getByRole('link', { name: /Clay Pot/ })))

  // ---- Closing again
  await owner.goto(`${WEB}/admin/settings`)
  const status = owner.getByRole('region', { name: 'Online shop' })
  await status.getByRole('button', { name: 'Close shop' }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'Close shop' }).click()
  check('the owner closes the shop in Settings', await seen(status.getByText('Closed. Customers cannot see it or order.')))
  await shopper.goto(`${WEB}/store/${slug}`)
  check('shoppers see it at once', await seen(shopper.getByText(closedText)))
  await shopper.getByRole('link', { name: 'Your orders' }).click()
  check('and still reach their orders', await seen(shopper.getByRole('link', { name: /Clay Pot/ })))
  const phone = await open(390)
  await phone.goto(`${WEB}/login`)
  await phone.getByLabel('Email').fill(email.toUpperCase())
  await phone.getByLabel('Password').fill(password)
  await phone.getByRole('button', { name: /Log in/ }).click()
  check('logging in ignores capitals in the email', await phone.waitForURL('**/admin/dashboard').then(() => true, () => false))
  check('Home on a phone fits', (await seen(phone.getByRole('button', { name: 'Open shop' }))) && (await wide(phone)) <= 0)
  await phone.getByRole('button', { name: 'Open shop' }).click()
  check('and opens it again', await seen(phone.getByText('Your shop is open').first()))
} catch (e) {
  check('the run finished', false, e.message.split('\n')[0])
}
check('no page errors', problems.length === 0, problems.join('; '))
await browser.close()
console.log(failures === 0 ? '\nAll setup checks passed.' : `\n${failures} check(s) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
