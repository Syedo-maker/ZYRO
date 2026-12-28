// The way back (December 2026): every role has a plain, visible way home from the shared pages, and
// nobody sees a link that is not for them. At 1280 px and 390 px.
//
//  - The ZYRO logo goes to each person's home: a platform admin to Platform, owner and Manager to the
//    dashboard, a Cashier to the register, a shopper to the shop directory, a visitor to the landing page.
//  - A platform admin sees the account menu with Platform, Feedback inbox and Security (and Sign out)
//    on /shop, on a storefront, and on Terms, Privacy and Contact.
//  - On /shop and on someone else's storefront, a platform admin, owner, Manager or Cashier gets a bar
//    with "Back to Platform", "Back to dashboard" or "Back to the register". Clicking it goes there.
//  - The sign-in pages' logo goes to the landing page.
//  - A visitor and a shopper never see a link into /admin or /pos, and never see the bar.
//  - Every way back is a real link (an href, not a script), at least 44 px tall on a phone.
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/way-back.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const PASSWORD = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
async function appears(locator, timeout = 15000) {
  try {
    await locator.first().waitFor({ timeout })
    return true
  } catch {
    return false
  }
}
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
const e2e = (path, body) => fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())

// ---- Set-up: one store with a product, its Manager and Cashier, a shopper and a platform admin with no store.
const ownerEmail = `e2e-wb-owner-${suffix}@example.com`
const reg = await api('POST', '/auth/register', { body: { email: ownerEmail, password: PASSWORD, storeName: 'E2E Way Back Co', storeSlug: `e2e-wb-${suffix}`, currency: 'PKR' } })
if (reg.status !== 201) throw new Error(`owner: ${reg.status}`)
const ownerToken = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token: ownerToken })).json[0].id
await api('POST', `/stores/${storeId}/products`, { token: ownerToken, body: { title: 'Clay Chai Cup', price: 450, stock: 10, category: 'kitchen' } })
await api('PATCH', `/stores/${storeId}/payments/settings`, { token: ownerToken, body: { codEnabled: true } })
const staff = {}
for (const role of ['manager', 'cashier']) {
  staff[role] = `e2e-wb-${role}-${suffix}@example.com`
  const r = await api('POST', `/stores/${storeId}/staff`, { token: ownerToken, body: { email: staff[role], name: `E2E ${role}`, password: PASSWORD, role } })
  if (r.status !== 201) throw new Error(`${role}: ${r.status}`)
}
const shopperEmail = `e2e-wb-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const adminEmail = `e2e-wb-admin-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: adminEmail, password: PASSWORD } })).status !== 201) throw new Error('admin')
await e2e('/__e2e/make-admin', { email: adminEmail })

const ROLES = {
  admin: { email: adminEmail, home: '/admin/platform', back: 'Back to Platform' },
  owner: { email: ownerEmail, home: '/admin/dashboard', back: 'Back to dashboard' },
  manager: { email: staff.manager, home: '/admin/dashboard', back: 'Back to dashboard' },
  cashier: { email: staff.cashier, home: `/pos/${storeId}`, back: 'Back to the register' },
  shopper: { email: shopperEmail, home: '/shop', back: null },
  visitor: { email: null, home: '/', back: null },
}

const browser = await chromium.launch()
const problems = []
async function open(role, viewport) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  const email = ROLES[role].email
  if (email) {
    await page.goto(`${WEB}/login`)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(PASSWORD)
    await page.getByRole('button', { name: /log in|sign in/i }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
  }
  return { page, context }
}
const path = (page) => new URL(page.url()).pathname
const menuButton = (page) => page.getByRole('button', { name: /^Account menu for / })
const homeBar = (page) => page.getByRole('region', { name: 'Your home' })
/** The link's height on screen, and that it is a real link to a fixed address. */
async function realLink(link) {
  const box = await link.boundingBox()
  const href = await link.getAttribute('href')
  return { tall: !!box && box.height >= 44, height: box ? Math.round(box.height) : 0, href }
}
/** Waits for the page's own content, then counts links into the dashboard or the register. */
const privateLinks = (page) => page.locator('a[href^="/admin"], a[href^="/pos"]').count()

try {
  for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    for (const role of Object.keys(ROLES)) {
      const r = ROLES[role]
      const tag = `${vw} ${role}`
      const { page, context } = await open(role, viewport)

      // ---- /shop: the logo, the bar, the menu
      await page.goto(`${WEB}/shop`)
      await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
      const logo = page.getByRole('link', { name: role === 'visitor' ? 'ZYRO home' : 'ZYRO, go to your home page' })
      await appears(logo)
      check(`${tag}: on /shop the ZYRO logo goes to ${r.home}`, (await logo.first().getAttribute('href')) === r.home, await logo.first().getAttribute('href'))
      if (r.back) {
        const link = homeBar(page).getByRole('link', { name: r.back })
        const shown = await appears(link)
        check(`${tag}: /shop shows "${r.back}"`, shown)
        if (shown) {
          const l = await realLink(link)
          check(`${tag}: "${r.back}" is a real link, 44 px or taller`, l.href === r.home && l.tall, `${l.href}, ${l.height} px`)
          await link.click()
          await page.waitForURL((u) => u.pathname === r.home, { timeout: 15000 }).catch(() => undefined)
          check(`${tag}: "${r.back}" leads to ${r.home}`, path(page) === r.home, path(page))
          await page.goBack()
          await page.waitForURL('**/shop', { timeout: 15000 }).catch(() => undefined)
          check(`${tag}: the browser back button still returns to /shop`, path(page) === '/shop', path(page))
        }
      } else {
        await page.waitForTimeout(500)
        check(`${tag}: /shop shows no "Back to" bar`, (await homeBar(page).count()) === 0)
      }
      if (role === 'visitor' || role === 'shopper') {
        check(`${tag}: /shop has no link into a dashboard or register`, (await privateLinks(page)) === 0)
      }
      check(`${tag}: /shop has no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))

      // ---- The account menu: the platform admin's own pages, and nothing private for a shopper
      if (role !== 'visitor') {
        const button = menuButton(page)
        await appears(button)
        await button.click()
        const panel = page.locator(`[id="${await button.getAttribute('aria-controls')}"]`)
        const names = await panel.getByRole('link').allInnerTexts()
        if (role === 'admin') {
          for (const n of ['Platform', 'Feedback inbox', 'Security']) check(`${tag}: the menu on /shop offers ${n}`, names.includes(n), names.join(', '))
          check(`${tag}: and Sign out`, (await panel.getByRole('button', { name: 'Sign out' }).count()) === 1)
        } else {
          check(`${tag}: the menu has no platform pages`, !names.some((n) => ['Platform', 'Feedback inbox', 'Security'].includes(n)), names.join(', '))
        }
        if (role === 'shopper') check(`${tag}: the menu has no dashboard, register or settings`, !names.some((n) => /Dashboard|Register|Settings/.test(n)), names.join(', '))
        await page.keyboard.press('Escape')
      }

      // ---- The storefront: the owner keeps "Your store"; everyone else who has a home elsewhere gets the bar
      await page.goto(`${WEB}/store/${storeId}`)
      await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 20000 })
      if (role === 'admin') {
        const link = homeBar(page).getByRole('link', { name: 'Back to Platform' })
        check(`${tag}: a storefront shows "Back to Platform"`, await appears(link))
        check(`${tag}: a storefront shows the account menu`, await appears(menuButton(page)))
        await menuButton(page).click()
        const panel = page.locator(`[id="${await menuButton(page).getAttribute('aria-controls')}"]`)
        const names = await panel.getByRole('link').allInnerTexts()
        for (const n of ['Platform', 'Feedback inbox', 'Security']) check(`${tag}: the menu on a storefront offers ${n}`, names.includes(n), names.join(', '))
        await page.keyboard.press('Escape')
      } else if (role === 'owner' || role === 'manager' || role === 'cashier') {
        check(`${tag}: their own store keeps the "Your store" bar`, await appears(page.getByRole('region', { name: 'Your store' }).getByRole('link', { name: /Back to (dashboard|the register)/ })))
      } else {
        await page.waitForTimeout(500)
        check(`${tag}: a storefront shows no bar`, (await homeBar(page).count()) === 0 && (await page.getByRole('region', { name: 'Your store' }).count()) === 0)
        check(`${tag}: a storefront has no link into a dashboard or register`, (await privateLinks(page)) === 0)
      }
      const allShops = page.getByRole('link', { name: 'All shops', exact: true }).first()
      const shops = await realLink(allShops)
      check(`${tag}: the storefront's "All shops" is a real link, 44 px or taller`, shops.href === '/shop' && shops.tall, `${shops.href}, ${shops.height} px`)

      // ---- Terms, Privacy and Contact: the logo goes home, and the menu is there for anyone signed in
      for (const legal of ['/terms', '/privacy', '/contact']) {
        await page.goto(`${WEB}${legal}`)
        await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15000 })
        const legalLogo = page.getByRole('link', { name: role === 'visitor' ? 'ZYRO home' : 'ZYRO, go to your home page' })
        await appears(legalLogo, 8000)
        check(`${tag}: on ${legal} the logo goes to ${r.home}`, (await legalLogo.first().getAttribute('href').catch(() => null)) === r.home)
        if (role === 'visitor') {
          check(`${tag}: ${legal} has no account menu`, (await menuButton(page).count()) === 0)
        } else {
          check(`${tag}: ${legal} has the account menu`, await appears(menuButton(page), 8000))
        }
        if (role === 'admin') {
          await menuButton(page).click()
          const panel = page.locator(`[id="${await menuButton(page).getAttribute('aria-controls')}"]`)
          const names = await panel.getByRole('link').allInnerTexts()
          check(`${tag}: the menu on ${legal} offers Platform, Feedback inbox and Security`, ['Platform', 'Feedback inbox', 'Security'].every((n) => names.includes(n)), names.join(', '))
          await page.keyboard.press('Escape')
        }
        if (role === 'visitor' || role === 'shopper') check(`${tag}: ${legal} has no link into a dashboard or register`, (await privateLinks(page)) === 0)
        check(`${tag}: ${legal} has no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
      }

      // ---- The register: the logo goes to the person's home
      if (role === 'cashier' || role === 'manager') {
        await page.goto(`${WEB}/pos/${storeId}`)
        const posLogo = page.getByRole('link', { name: 'ZYRO, go to your home page' })
        if (await appears(posLogo, 20000)) {
          const want = role === 'cashier' ? `/pos/${storeId}` : '/admin/dashboard'
          check(`${tag}: in the register the logo goes to ${want}`, (await posLogo.getAttribute('href')) === want, await posLogo.getAttribute('href'))
        } else {
          check(`${tag}: the register shows the ZYRO logo as a link`, false, 'did not appear')
        }
      }

      // ---- The sign-in pages: the logo goes to the landing page
      if (role === 'visitor') {
        for (const p of ['/login', '/register', '/forgot-password']) {
          await page.goto(`${WEB}${p}`)
          const authLogo = page.getByRole('link', { name: 'ZYRO home' })
          check(`${tag}: on ${p} the logo goes to the landing page`, (await appears(authLogo)) && (await authLogo.getAttribute('href')) === '/')
        }
      }
      await context.close()
    }
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All way-back checks passed.' : `${failures} way-back checks failed.`)
process.exit(failures === 0 ? 0 : 1)
