// Where a shop is found (launch plan, phase 8):
//   - the owner changes the shop's link, and the old one still opens it
//   - on Free the domain is an upgrade; on Pro the owner adds it and gets the records to copy
//   - once the records are there the shop opens on its domain, at short addresses, without ZYRO's bar
//   - its ZYRO address leads customers to the domain, and its owner stays where they are logged in
//
// Setup: the e2e server and the built site, then:  WEB=... API_ROOT=... node e2e/shop-domain.e2e.mjs
// The domain is a made-up name that this browser alone resolves to this computer. A real one
// always has HTTPS; without it browsers have no crypto.randomUUID, so the test puts one in its place.
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const tag = Date.now().toString(36)
const domain = `shop-${tag}.example.com`
const OWN = `http://${domain}:${new URL(WEB).port}`
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const seen = (locator) => locator.first().waitFor({ timeout: 15000 }).then(() => true, () => false)
const seenAttached = (locator) => locator.waitFor({ state: 'attached', timeout: 5000 }).then(() => true, () => false)
const at = (page, url) => page.waitForURL(url, { timeout: 15000 }).then(() => true, () => false)
async function api(method, path, token, body) {
  const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
  return res.json()
}
const e2e = (path, body) => fetch(`${ROOT}/__e2e/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const email = `e2e-domain-${tag}@example.com`
const slug = `e2e-domain-${tag}`
const { accessToken: token } = await api('POST', '/auth/register', null, { email, password: 'password123', storeName: 'Domain shop', storeSlug: slug })
const [{ id }] = await api('GET', '/users/me/stores', token)
const product = await api('POST', `/stores/${id}/products`, token, { title: 'Blue cup', price: 12, stock: 5, category: 'Cups', description: 'A cup.' })

const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${domain} localhost`] })
const problems = []
const page = async (viewport = { width: 1280, height: 900 }) => {
  const p = await (await browser.newContext({ viewport })).newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  return p
}
const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })

const owner = await page()
await owner.goto(`${WEB}/login`)
await owner.getByLabel('Email').fill(email)
await owner.getByLabel('Password').fill('password123')
await owner.getByRole('button', { name: 'Log in' }).click()
await owner.waitForURL(/\/admin/)
await owner.goto(`${WEB}/admin/settings`)
const panel = owner.getByRole('region', { name: 'Web address' })
check('Settings shows the shop\'s link', await seen(panel.getByRole('link', { name: new RegExp(`/s/${slug}$`) })))
check('on Free, a domain is an upgrade', await seen(panel.getByRole('link', { name: 'Upgrade to Pro' })))

await panel.getByRole('button', { name: 'Change' }).click()
const dialog = owner.getByRole('dialog')
const next = `${slug}-new`
await dialog.getByLabel('Shop link').fill(next)
check('a free link says so', await seen(dialog.getByText('available', { exact: true })))
await shot(owner, 'domain-link')
await dialog.getByRole('button', { name: 'Change link' }).click()
check('the link is changed', await seen(panel.getByRole('link', { name: new RegExp(`/s/${next}$`) })))

const visitor = await page()
await visitor.goto(`${WEB}/store/${slug}/products/${product.id}`)
check('the old link opens the shop and becomes the new one', await at(visitor, `${WEB}/store/${next}/products/${product.id}`))
check('on the same page', await seen(visitor.getByRole('heading', { name: 'Blue cup' })))

await e2e('billing', { storeId: id, kind: 'subscription', plan: 'PRO' })
await owner.reload()
await panel.getByRole('button', { name: 'Add domain' }).click()
await dialog.getByLabel('Domain').fill(`https://www.${domain}/`)
await dialog.getByRole('button', { name: 'Add domain' }).click()
const records = panel.getByRole('list', { name: 'Records to add' })
check('the records to add are listed', (await seen(records)) && (await records.getByRole('listitem').count()) === 3 && /zyro-[0-9a-f]{32}/.test(await records.innerText()))
await shot(owner, 'domain-records')
await owner.setViewportSize({ width: 390, height: 844 })
check('and fit a phone', await owner.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
await shot(owner, 'domain-records-phone')
await owner.setViewportSize({ width: 1280, height: 900 })
await e2e('dns', { domain })
await panel.getByRole('button', { name: 'Check again' }).click()
check('once they are there, the domain works', await seen(panel.getByText('Opens your shop', { exact: true })))
await shot(owner, 'domain-ready')

const shopper = await page()
await shopper.addInitScript(() => (crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16))))
await shopper.goto(OWN)
check('the shop opens on its domain', await seen(shopper.getByRole('link', { name: 'Domain shop' })), shopper.url())
check('without ZYRO\'s bar', (await shopper.getByRole('navigation', { name: 'ZYRO', exact: true }).count()) === 0)
await shopper.getByRole('link', { name: /Blue cup/ }).first().waitFor()
await shot(shopper, 'domain-home')
await shopper.getByRole('link', { name: /Blue cup/ }).first().click()
check('at short addresses', await at(shopper, `${OWN}/products/${product.id}`), shopper.url())
await shopper.getByRole('heading', { level: 1, name: 'Blue cup' }).waitFor()
check('that search engines are told about', await seenAttached(shopper.locator(`link[rel="canonical"][href="${OWN}/products/${product.id}"]`)))
await Promise.all([shopper.waitForResponse((r) => r.url().endsWith('/cart/items') && r.ok()), shopper.getByRole('button', { name: 'Add to cart' }).first().click()])
await shopper.goto(`${OWN}/cart`)
check('an address opened directly works, with the cart kept', await seen(shopper.getByText('Blue cup')))
await shopper.goBack()
check('and so does the back button', await seen(shopper.getByRole('heading', { name: 'Blue cup' })))
const zyro = shopper.getByRole('contentinfo').getByRole('link', { name: 'ZYRO', exact: true })
check('what is ZYRO\'s leads to ZYRO', !(await zyro.getAttribute('href')).startsWith('/') && !(await zyro.getAttribute('href')).includes(domain), await zyro.getAttribute('href'))
await shopper.goto(`${OWN}/nothing-here`)
check('an unknown address says so, inside the shop', (await seen(shopper.getByRole('heading', { name: 'Page not found' }))) && (await shopper.getByRole('link', { name: 'Back to the shop' }).getAttribute('href')) === '/')

let sentTo = null
await visitor.route(`https://${domain}/**`, (route) => {
  sentTo = route.request().url()
  return route.fulfill({ body: 'the shop' })
})
await visitor.goto(`${WEB}/store/${next}/products/${product.id}?variant=x`)
await visitor.getByText('the shop').waitFor({ timeout: 15000 }).catch(() => undefined)
check('its ZYRO address leads customers to the same page there', sentTo === `https://${domain}/products/${product.id}?variant=x`, sentTo)
await owner.goto(`${WEB}/store/${next}`)
check('and its owner stays', (await seen(owner.getByRole('link', { name: 'Domain shop' }))) && owner.url().startsWith(WEB))

await owner.goto(`${WEB}/admin/settings`)
await panel.getByRole('button', { name: 'Remove' }).click()
await dialog.getByRole('button', { name: 'Remove domain' }).click()
check('the domain can be removed', await seen(panel.getByRole('button', { name: 'Add domain' })))

check('no page broke', problems.length === 0, problems.join(' | '))
await browser.close()
console.log(failures ? `\n${failures} checks failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
