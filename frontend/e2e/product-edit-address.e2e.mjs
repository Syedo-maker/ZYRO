// The product form has its own address (Prompt 15, item 7): /admin/products/new and
// /admin/products/<id>/edit, with "Back to products" from the route map. Checks, at 1280 px and 390 px
// where it matters:
//   1. The form works as before: a required title, the "create a category first" message, Write with
//      AI and its monthly allowance, image upload, save and Cancel.
//   2. Tenant isolation: another store's product id shows "not found", never that store's product.
//   3. Roles: a Cashier gets the read-only list and its note (no form), a customer is sent to the shop
//      list and a visitor to log in, as on every other dashboard page.
//   4. A refresh or a new tab on the address opens the same form; an unknown id shows "not found" with
//      "Back to products".
//   5. The browser's back button and Cancel both return to the Products page.
//
// Each role signs in once (the known sign-in refresh problem, December 2026).
//
// Setup: the usual e2e server and Vite, then:
//   WEB=http://localhost:5173 API_ROOT=http://localhost:5000 node e2e/product-edit-address.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const ROOT = requiredAddress('API_ROOT')
const API = `${ROOT}/api/v1`
const suffix = Date.now().toString(36)
const PASSWORD = 'password123'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const visible = (locator, timeout = 15000) => locator.first().waitFor({ timeout }).then(() => true, () => false)
async function api(method, p, { token, body } = {}) {
  const res = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const t = await res.text()
  return { status: res.status, json: t ? JSON.parse(t) : null }
}
async function store(tag, name, product) {
  const email = `e2e-pedit-${tag}-${suffix}@example.com`
  const reg = await api('POST', '/auth/register', { body: { email, password: PASSWORD, storeName: name, storeSlug: `e2e-pedit-${tag}-${suffix}`, currency: 'PKR' } })
  if (reg.status !== 201) throw new Error(`${tag}: ${reg.status}`)
  const token = reg.json.accessToken
  const id = (await api('GET', '/users/me/stores', { token })).json[0].id
  const productId = product ? (await api('POST', `/stores/${id}/products`, { token, body: { title: product, price: 450, stock: 10, category: 'kitchen' } })).json.id : null
  return { email, token, id, productId, product }
}

// ---- Set-up: store A (its owner and a Cashier), store B (another owner's product, never to be shown
// in A's dashboard), store C with no categories yet, a customer.
const A = await store('a', 'E2E Product Edit Home', 'Clay Chai Cup')
const B = await store('b', 'E2E Product Edit Other', 'Secret Teapot Of Shop B')
const C = await store('c', 'E2E Product Edit Empty', null)
const cashierEmail = `e2e-pedit-cashier-${suffix}@example.com`
if ((await api('POST', `/stores/${A.id}/staff`, { token: A.token, body: { email: cashierEmail, name: 'E2E cashier', password: PASSWORD, role: 'cashier' } })).status !== 201) throw new Error('cashier')
const shopperEmail = `e2e-pedit-shopper-${suffix}@example.com`
if ((await api('POST', '/auth/register-customer', { body: { email: shopperEmail, password: PASSWORD } })).status !== 201) throw new Error('shopper')
const EDIT_A = `/admin/products/${A.productId}/edit`

const browser = await chromium.launch()
const problems = []
async function signedIn(email, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.on('pageerror', (e) => problems.push(e.message))
  if (email) {
    await page.goto(`${WEB}/login`)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(PASSWORD)
    await page.getByRole('button', { name: /log in|sign in/i }).click()
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 })
  }
  return { context, page }
}
const path = (page) => new URL(page.url()).pathname
const formHeading = (page, name) => page.getByRole('heading', { name, exact: true })
async function backToProducts(page, tag) {
  const link = page.getByRole('link', { name: 'Back to products', exact: true })
  const ok = await visible(link)
  const box = ok ? await link.first().boundingBox() : null
  check(`${tag}: "Back to products" is a real link to /admin/products, 44 px or taller`, ok && (await link.first().getAttribute('href')) === '/admin/products' && !!box && box.height >= 44, box ? `${Math.round(box.height)} px` : 'no link')
}

try {
  // ---- The owner: the addresses, refresh and new tab, back button and Cancel, save, the form's tools
  {
    const { context, page } = await signedIn(A.email)
    for (const [vw, viewport] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844 }]]) {
      await page.setViewportSize(viewport)
      await page.goto(`${WEB}/admin/products`)
      await page.getByRole('button', { name: `Edit ${A.product}` }).click({ timeout: 10000 }).catch(() => undefined)
      await page.waitForURL((u) => u.pathname === EDIT_A, { timeout: 10000 }).catch(() => undefined)
      check(`${vw} owner: Edit opens ${'/admin/products/<id>/edit'}`, path(page) === EDIT_A, path(page))
      check(`${vw} owner: the edit form is shown`, await visible(formHeading(page, `Edit ${A.product}`)))
      await backToProducts(page, `${vw} owner, edit`)

      // The browser's back button returns to Products, with the form closed.
      await page.goBack()
      await page.waitForURL((u) => u.pathname === '/admin/products', { timeout: 10000 }).catch(() => undefined)
      check(`${vw} owner: the back button returns to /admin/products`, path(page) === '/admin/products', path(page))
      check(`${vw} owner: and the form is closed`, (await formHeading(page, `Edit ${A.product}`).count()) === 0)

      await page.getByRole('button', { name: '+ Add product' }).click({ timeout: 10000 }).catch(() => undefined)
      await page.waitForURL((u) => u.pathname === '/admin/products/new', { timeout: 10000 }).catch(() => undefined)
      check(`${vw} owner: + Add product opens /admin/products/new`, path(page) === '/admin/products/new', path(page))
      check(`${vw} owner: the add form is shown`, await visible(formHeading(page, 'Add product')))
      await backToProducts(page, `${vw} owner, new`)
      // Cancel returns to Products too.
      await page.getByRole('button', { name: 'Cancel', exact: true }).click({ timeout: 10000 }).catch(() => undefined)
      await page.waitForURL((u) => u.pathname === '/admin/products', { timeout: 10000 }).catch(() => undefined)
      check(`${vw} owner: Cancel returns to /admin/products`, path(page) === '/admin/products' && (await formHeading(page, 'Add product').count()) === 0, path(page))
    }
    await page.setViewportSize({ width: 1280, height: 900 })

    // A refresh, and a new tab, on the edit address open the same form with the product in it.
    // Wait for the page to finish loading before the refresh: reloading while its sign-in refresh call is
    // still running cancels that call and signs the person out (the known refresh issue, not this page).
    await page.goto(`${WEB}${EDIT_A}`)
    await formHeading(page, `Edit ${A.product}`).waitFor({ timeout: 15000 }).catch(() => undefined)
    await page.waitForLoadState('networkidle').catch(() => undefined)
    await page.reload()
    check('owner: a refresh on the edit address opens the same form', (await visible(formHeading(page, `Edit ${A.product}`))) && (await page.getByLabel('Title', { exact: true }).inputValue({ timeout: 10000 }).catch(() => '')) === A.product)
    const tab = await context.newPage()
    await tab.goto(`${WEB}${EDIT_A}`)
    check('owner: a new tab on the edit address opens the same form', (await visible(formHeading(tab, `Edit ${A.product}`))) && (await tab.getByLabel('Title', { exact: true }).inputValue({ timeout: 10000 }).catch(() => '')) === A.product)
    await tab.close()

    // An unknown id: a clear "not found" with the way back.
    await page.goto(`${WEB}/admin/products/no-such-product/edit`)
    check('owner: an unknown product id says it was not found', await visible(page.getByRole('heading', { name: 'Product not found' })))
    await backToProducts(page, 'owner, unknown id')
    check('owner: and shows no form', (await page.getByLabel('Title', { exact: true }).count()) === 0)

    // Tenant isolation: store B's product id in store A's dashboard.
    await page.goto(`${WEB}/admin/products/${B.productId}/edit`)
    check("owner: another store's product id says not found", await visible(page.getByRole('heading', { name: 'Product not found' })))
    await page.waitForTimeout(500)
    check("owner: and never shows that store's product", !(await page.content()).includes(B.product))

    // The form works as before. A required title: an empty one is not saved.
    await page.goto(`${WEB}${EDIT_A}`)
    await visible(formHeading(page, `Edit ${A.product}`))
    await page.getByLabel('Title', { exact: true }).fill('').catch(() => undefined)
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 10000 }).catch(() => undefined)
    await page.waitForTimeout(400)
    check('form: an empty title is refused, and the form stays open', path(page) === EDIT_A && (await page.getByLabel('Title', { exact: true }).evaluate((el) => el.validity.valueMissing, undefined, { timeout: 10000 }).catch(() => false)))
    // Image upload: the picture appears in the form.
    await page.getByLabel('Title', { exact: true }).fill(A.product).catch(() => undefined)
    await page.getByLabel('Product image file').setInputFiles({ name: 'cup.png', mimeType: 'image/png', buffer: png }).catch(() => undefined)
    check('form: an image uploads and shows in the form', await visible(page.getByRole('button', { name: 'Remove image' })))
    // Save: back to Products, the change is listed.
    await page.getByLabel('Title', { exact: true }).fill(`${A.product} Large`).catch(() => undefined)
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 10000 }).catch(() => undefined)
    await page.waitForURL((u) => u.pathname === '/admin/products', { timeout: 15000 }).catch(() => undefined)
    check('form: Save returns to /admin/products', path(page) === '/admin/products', path(page))
    check('form: the saved title is listed', await visible(page.getByRole('button', { name: `Edit ${A.product} Large` })))
    // Write with AI on the address, and its monthly allowance.
    await page.goto(`${WEB}/admin/products/new`)
    await page.getByRole('button', { name: 'Write with AI' }).click({ timeout: 10000 }).catch(() => undefined)
    check('form: Write with AI offers suggestions and says each uses one generation', await visible(page.getByRole('button', { name: 'Suggest 4 options (uses 1 generation)' })))
    for (let i = 0; i < 16; i++) {
      const r = await api('POST', `/stores/${A.id}/product-ideas`, { token: A.token, body: { title: 'Clay cup', category: 'kitchen' } })
      if (r.status === 402) break
    }
    await page.getByRole('button', { name: 'Suggest 4 options (uses 1 generation)' }).click({ timeout: 10000 }).catch(() => undefined)
    check('form: with the allowance used up, it says so and the form still works by hand', (await visible(page.getByText('You can still write the title and description yourself below.'))) && (await page.getByLabel('Title', { exact: true }).isEditable({ timeout: 10000 }).catch(() => false)))
    await context.close()
  }

  // ---- A shop with no categories: the message from PR #121 on the add address
  {
    const { context, page } = await signedIn(C.email)
    await page.goto(`${WEB}/admin/products/new`)
    check('form: with no categories it says to create one first, with a link', (await visible(page.getByText('You have no categories yet.'))) && (await page.getByRole('link', { name: 'Create a category' }).getAttribute('href', { timeout: 10000 }).catch(() => null)) === '/admin/categories')
    await page.getByLabel('Title', { exact: true }).fill('Clay Bowl').catch(() => undefined)
    await page.getByLabel('Price (MRP)').fill('300').catch(() => undefined)
    await page.locator('#stock').fill('5').catch(() => undefined)
    await page.getByRole('button', { name: 'Save', exact: true }).click({ timeout: 10000 }).catch(() => undefined)
    check('form: saving says the shop has no categories yet', await visible(page.getByText('Your shop has no categories yet. Create a category first, then save the product.')))
    check('form: and stays on the add address', path(page) === '/admin/products/new', path(page))
    await context.close()
  }

  // ---- Roles: a Cashier sees the read-only list and its note, never the form
  {
    const { context, page } = await signedIn(cashierEmail)
    for (const p of [EDIT_A, '/admin/products/new']) {
      await page.goto(`${WEB}${p}`)
      check(`cashier: ${p.replace(A.productId, '<id>')} shows the read-only list and why`, await visible(page.getByText('You can see this store\'s products.', { exact: false })))
      check(`cashier: ${p.replace(A.productId, '<id>')} shows no form`, (await page.getByLabel('Title', { exact: true }).count()) === 0 && (await formHeading(page, `Edit ${A.product} Large`).count()) === 0)
    }
    await context.close()
  }
  // ---- A customer goes to the shop list, a visitor to log in (as on every dashboard page)
  {
    const { context, page } = await signedIn(shopperEmail)
    for (const p of [EDIT_A, '/admin/products/new']) {
      await page.goto(`${WEB}${p}`)
      await page.waitForURL((u) => u.pathname === '/shop', { timeout: 15000 }).catch(() => undefined)
      check(`customer: ${p.replace(A.productId, '<id>')} sends them to /shop`, path(page) === '/shop', path(page))
    }
    await context.close()
  }
  {
    const { context, page } = await signedIn(null)
    for (const p of [EDIT_A, '/admin/products/new']) {
      await page.goto(`${WEB}${p}`)
      await page.waitForURL((u) => u.pathname === '/login', { timeout: 15000 }).catch(() => undefined)
      check(`visitor: ${p.replace(A.productId, '<id>')} sends them to log in`, path(page) === '/login', path(page))
    }
    await context.close()
  }
  check('no page errors in the browser', problems.length === 0, problems.slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failures === 0 ? 'All product address checks passed.' : `${failures} product address checks failed.`)
process.exit(failures === 0 ? 0 : 1)
