// The shop's own pages and menu in a real browser, collections at their own address, and what search engines read.
// Run: WEB=... API_ROOT=... node e2e/pages-menu.e2e.mjs, then backend/scripts/cleanup-test-data.ts.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const suffix = Date.now().toString(36)
const slug = `e2e-pages-${suffix}`
const email = `${slug}@example.com`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? `  (${detail})` : ''}`)
}
const api = async (method, path, token, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  return res.json().catch(() => null)
}

const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Clay House', storeSlug: slug, currency: 'PKR' })
const id = (await api('GET', '/users/me/stores', token))[0].id
const add = async (title, price, category) => (await api('POST', `/stores/${id}/products`, token, { title, price, stock: 5, category })).id
const mug = await add('Blue Mug', 900, 'Mugs')
await add('Clay Bowl', 1500, 'Bowls')
const gifts = await api('POST', `/stores/${id}/catalog/collections`, token, { title: 'Gifts under 1,000', description: 'Small things.', kind: 'rules', rules: [{ field: 'price_below', value: '1000' }] })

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

  // A page, from a start.
  await page.goto(`${WEB}/admin/pages`)
  await page.getByText('Your shop shows its categories').waitFor()
  await page.getByRole('link', { name: 'Write page' }).click()
  await page.getByRole('group', { name: 'Start from' }).getByRole('button', { name: 'About us' }).click()
  await page.getByText('Fill in the [brackets]').waitFor()
  await shot(page, 'start')
  await page.getByLabel('Text', { exact: true }).fill('We throw every pot by hand.\n\n# Find us\n\n- Main Bazaar, Multan\n- https://example.com/map')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('link', { name: 'View page' }).waitFor()
  check('page: saved, with an address from its title', (await page.getByRole('link', { name: 'View page' }).getAttribute('href')).endsWith(`/store/${slug}/pages/about-us`))
  await shot(page, 'page-saved')

  // The menu.
  await page.getByRole('link', { name: 'Back to pages' }).click()
  const add2 = page.getByLabel('Add a link')
  await add2.selectOption({ label: 'About us' })
  await add2.selectOption({ label: 'Gifts under 1,000' })
  await add2.selectOption({ label: 'Mugs' })
  await page.getByRole('button', { name: 'Move Gifts under 1,000 up' }).click()
  await shot(page, 'menu')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Menu saved').first().waitFor()

  // The shop.
  const shop = await open(1280, 900)
  await shop.goto(`${WEB}/store/${slug}`)
  const menu = shop.getByRole('navigation', { name: 'Main menu' })
  await menu.waitFor()
  check('shop: the menu is the one chosen, in its order', (await menu.getByRole('link').allInnerTexts()).join('|') === 'All products|Gifts under 1,000|About us|Mugs', (await menu.innerText()))
  await menu.getByRole('link', { name: 'Gifts under 1,000' }).click()
  await shop.waitForURL(`**/collections/${gifts.id}`)
  await shop.getByText('1 result').waitFor()
  check('collection: has its own address and is marked in the menu', (await menu.getByRole('link', { name: 'Gifts under 1,000' }).getAttribute('aria-current')) === 'page')
  check('collection: search engines are told that address', (await shop.locator('link[rel=canonical]').getAttribute('href')).endsWith(`/collections/${gifts.id}`))
  await shot(shop, 'collection')
  await shop.getByRole('link', { name: /Blue Mug/ }).first().click()
  await shop.getByRole('heading', { level: 1, name: 'Blue Mug' }).waitFor()
  const data = JSON.parse(await shop.locator('script[type="application/ld+json"]').textContent())
  check('product: its price and stock are there for Google', data['@graph'][0].offers.price === '900.00' && data['@graph'][0].offers.availability.endsWith('InStock'))
  await shop.getByRole('link', { name: 'Back to results' }).click()
  await shop.waitForURL(`**/collections/${gifts.id}`)
  check('product: the way back leads to the collection', true)
  await shop.getByRole('heading', { level: 1, name: 'Gifts under 1,000' }).waitFor()
  check('only one product is described at a time', (await shop.locator('script[type="application/ld+json"]').count()) === 0)
  await shop.goto(`${WEB}/store/${slug}/products?collection=${gifts.id}&sort=newest`)
  await shop.waitForURL(`**/collections/${gifts.id}?sort=newest`)
  check('collection: an old link still opens it', true)
  await shop.getByRole('contentinfo').getByRole('link', { name: 'About us' }).click()
  await shop.getByRole('heading', { level: 1, name: 'About us' }).waitFor()
  check('page: headings, lists and links are drawn', (await shop.getByRole('heading', { level: 2, name: 'Find us' }).count()) === 1 && (await shop.getByRole('link', { name: 'https://example.com/map' }).count()) === 1)
  await shot(shop, 'about')
  await shop.goto(`${WEB}/store/${slug}/pages/nothing-here`)
  check('page: an unknown one says so', await shop.getByRole('heading', { level: 1 }).innerText().then((t) => /not|find|gone/i.test(t)))

  const phone = await open(390, 844)
  await phone.goto(`${WEB}/store/${slug}/pages/about-us`)
  await phone.getByRole('button', { name: 'Open menu' }).click()
  const drawer = phone.getByRole('navigation', { name: 'Shop menu' })
  check('phone: the menu has the same links', (await drawer.getByRole('link', { name: 'Gifts under 1,000' }).count()) === 1)
  await phone.waitForTimeout(400)
  await shot(phone, 'phone-menu')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${WEB}/admin/pages`)
  await page.getByRole('button', { name: 'Remove Mugs' }).waitFor()
  await shot(page, 'phone-pages')
  check('phone: the page fits', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${WEB}/admin/marketing`)
  await page.getByRole('button', { name: 'Copy product link' }).waitFor()
  await shot(page, 'marketing')
  const feed = await fetch(`${WEB}/api/v1/seo/shops/${slug}/products.xml`).then((r) => r.text())
  check('product link: lists the products', feed.includes(mug) && feed.includes('900.00 PKR'))
  check('no page errors', problems.length === 0, problems.join('; '))
} finally {
  await browser.close()
}
console.log(failures ? `${failures} failed` : 'All passed')
process.exit(failures ? 1 : 0)
