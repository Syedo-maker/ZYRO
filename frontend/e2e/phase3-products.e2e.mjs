// Products and stock, start to finish (launch plan, phase 3): an owner makes a shirt in sizes and colours
// in the product editor, a shopper picks one and buys it, the register sells another by scanning and by
// choosing, the stock page shows and changes what is left, products are grouped, changed several at a
// time, and brought in from a spreadsheet after a preview.
//
// Setup: the backend (npm run dev or the e2e server) and the frontend, then:
//   WEB=... API_ROOT=... node e2e/phase3-products.e2e.mjs
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const email = `e2e-products-${suffix}@example.com`
const password = 'password123'
let failures = 0
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
}
const api = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const reg = await api('POST', '/auth/register', { body: { email, password, storeName: `E2E Products ${suffix}`, storeSlug: `e2e-products-${suffix}`, currency: 'PKR' } })
check('setup: a new shop', reg.status === 201, String(reg.status))
const token = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token })).json[0].id
const S = `/stores/${storeId}`
await api('POST', `${S}/categories`, { token, body: { name: 'Clothing' } })
const mug = (await api('POST', `${S}/products`, { token, body: { title: 'Tea Mug', actualPrice: 450, stock: 9, category: 'Kitchen' } })).json
await api('PATCH', `${S}/payments/settings`, { token, body: { codEnabled: true } })
await api('POST', `${S}/shipping-zones`, { token, body: { name: 'Pakistan', rateAmount: 200 } })
const shirt = async () => (await api('GET', `${S}/catalog/products?q=Linen%20shirt`, { token })).json.data[0]
const stockOf = async (title) => (await shirt()).variants.find((v) => v.title === title)?.stock

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
page.setDefaultTimeout(12000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const wide = (p = page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
try {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: /log in|log in/i }).click()
  await page.waitForURL('**/admin/**')

  // ---- A shirt in three sizes and two colours
  await page.goto(`${WEB}/admin/products/new`)
  await page.locator('#title').fill('Linen shirt')
  await page.locator('#category').selectOption({ label: 'Clothing' })
  await page.getByLabel('Price (MRP)').fill('3000')
  await page.getByRole('button', { name: 'Add option' }).click()
  await page.getByLabel('Values', { exact: true }).fill('Small, Medium, Large')
  await page.getByLabel('Values', { exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Add option' }).click()
  await page.getByLabel('Values', { exact: true }).nth(1).fill('Wite, Blue')
  await page.getByLabel('Values', { exact: true }).nth(1).press('Enter')
  const variants = page.getByRole('region', { name: 'Variants' })
  check('three sizes in two colours make six variants, at the price typed first', (await variants.getByRole('listitem').count()) === 6 && (await page.getByLabel('Price (MRP) of Large, Blue').inputValue()) === '3000')
  await page.getByLabel('What to set').selectOption('stock')
  await page.getByLabel('Set to').fill('5')
  await page.getByRole('button', { name: 'Set all' }).click()
  await page.getByLabel('Price (MRP) of Large, Blue').fill('3400')
  await page.getByLabel('SKU of Small, Blue').fill(`LS-SB-${suffix}`)
  await page.getByRole('button', { name: 'Remove Large, Wite' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('link', { name: 'Edit Linen shirt' }).waitFor()
  const row = page.getByRole('row').filter({ hasText: 'Linen shirt' })
  check('the list shows its lowest price and the stock of all variants', /From Rs\s?3,000/.test(await row.innerText()) && /25 in 5 variants/.test(await row.innerText()), (await row.innerText()).replace(/\s+/g, ' '))
  const before = await shirt()

  // ---- Correcting a word keeps the stock; a count changed elsewhere is not put back
  await page.getByRole('link', { name: 'Edit Linen shirt' }).click()
  await page.getByLabel('Colour Wite').fill('White')
  await page.getByLabel('Colour Wite').press('Enter')
  await api('POST', `${S}/stock/adjust`, { token, body: { reason: 'received', items: [{ productId: before.id, variantId: before.variants.find((v) => v.title === 'Small, Wite').id, by: 3 }] } })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('link', { name: 'Edit Linen shirt' }).waitFor()
  const after = await shirt()
  check('a corrected colour keeps its variant and stock', after.variants[0].title === 'Small, White' && after.variants[0].id === before.variants[0].id)
  check('stock that came in while the form was open is kept', (await stockOf('Small, White')) === 8, String(await stockOf('Small, White')))

  // ---- The shop: a card says "Choose options"; the page prices and stocks each one
  const shopper = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  shopper.setDefaultTimeout(12000)
  shopper.on('pageerror', (e) => problems.push(e.message))
  // The choice goes through the address, so the button shows it a moment after the click.
  const pick = async (name) => {
    await shopper.getByRole('radio', { name }).click()
    await shopper.locator(`input[type=radio][value="${name}"]:checked`).waitFor({ state: 'attached' })
  }
  await shopper.goto(`${WEB}/store/${storeId}/products`)
  await shopper.getByRole('link', { name: 'Choose options for Linen shirt' }).click()
  await shopper.getByRole('heading', { name: 'Linen shirt', level: 1 }).waitFor()
  await pick('Blue')
  await pick('Large')
  check('the price follows the option', /3,400/.test(await shopper.locator('main').innerText()))
  await pick('White')
  check('a colour not made in Large goes to a size that is', !(await shopper.getByRole('radio', { name: 'Large' }).isChecked()) && (await shopper.getByRole('radio', { name: 'White' }).isChecked()))
  await pick('Medium')
  await shopper.reload()
  await shopper.getByRole('radio', { name: 'Medium' }).waitFor()
  check('the option chosen is in the address', (await shopper.getByRole('radio', { name: 'Medium' }).isChecked()) && (await shopper.getByRole('radio', { name: 'White' }).isChecked()))
  await shopper.getByRole('button', { name: 'Add to cart' }).first().click()
  await shopper.getByText('Linen shirt (Medium, White) added to your cart.').first().waitFor()
  await pick('Blue')
  await shopper.getByRole('button', { name: 'Add to cart' }).first().click()
  await shopper.getByText('Linen shirt (Medium, Blue) added to your cart.').first().waitFor()
  await shopper.goto(`${WEB}/store/${storeId}/cart`)
  await shopper.getByRole('button', { name: 'Increase quantity of Linen shirt (Medium, Blue)' }).click()
  await shopper.getByRole('group', { name: 'Quantity of Linen shirt (Medium, Blue)' }).getByText('2', { exact: true }).waitFor()
  await shopper.getByRole('button', { name: 'Remove Linen shirt (Medium, White) from cart' }).click()
  await shopper.getByRole('button', { name: 'Remove Linen shirt (Medium, White) from cart' }).waitFor({ state: 'detached' })
  check('two colours are two lines, changed on their own', await shopper.getByRole('group', { name: 'Quantity of Linen shirt (Medium, Blue)' }).isVisible())
  check('no sideways scroll on a phone', (await wide(shopper)) <= 0)

  // ---- The register: a scan adds that very option; a tap asks which
  await page.goto(`${WEB}/pos/${storeId}`)
  await page.getByRole('button', { name: /open (shift|register)/i }).click()
  const search = page.locator('#pos-search')
  await search.waitFor()
  await search.fill(`LS-SB-${suffix}`)
  await search.press('Enter')
  const sale = page.getByRole('complementary', { name: 'Current sale' })
  await sale.getByText('Linen shirt (Small, Blue)').waitFor()
  await search.fill('Tea')
  await page.getByRole('button', { name: /^Linen shirt/ }).waitFor({ state: 'detached' })
  await search.fill('no-such-code')
  await search.press('Enter')
  await page.getByText('No product with the code "no-such-code"').waitFor()
  check('an unknown code adds nothing, whatever was on screen', (await sale.getByText('Tea Mug').count()) === 0)
  await search.fill('Linen')
  await page.getByRole('button', { name: /Linen shirt/ }).filter({ hasText: 'in stock' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: /Large, Blue/ }).click()
  await sale.getByText('Linen shirt (Large, Blue)').waitFor()
  await page.getByRole('button', { name: /^Charge Rs/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /complete|charge|take/i }).first().click()
  await page.getByRole('dialog').getByText(/change|receipt|complete/i).first().waitFor()
  await page.waitForTimeout(500)
  check('the register took one of each from stock', (await stockOf('Small, Blue')) === 4 && (await stockOf('Large, Blue')) === 4, `${await stockOf('Small, Blue')}, ${await stockOf('Large, Blue')}`)

  // ---- Stock: one row an option, changed with a reason, moved, and all of it in the history
  await page.goto(`${WEB}/admin/stock/locations`)
  await page.getByRole('button', { name: 'Add location' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Warehouse')
  await page.getByRole('dialog').getByRole('button', { name: 'Add location' }).click()
  await page.getByText('Warehouse', { exact: true }).waitFor()
  await page.goto(`${WEB}/admin/stock?q=linen`)
  await page.getByRole('button', { name: 'Change Linen shirt (Small, Blue)' }).click()
  await page.getByLabel('What happened').selectOption({ label: 'Damaged' })
  await page.getByLabel('How many were damaged').fill('4')
  check('it says what will be left', await page.getByText('4 now, 0 after saving').isVisible())
  await page.getByLabel('Note (optional)').fill('Wet box')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByRole('row').filter({ hasText: 'Small, Blue' }).getByText('Sold out').waitFor()
  await page.getByRole('link', { name: /Sold out 1/ }).click()
  await page.getByRole('row').filter({ hasText: 'Large, Blue' }).waitFor({ state: 'detached' })
  check('the Sold out tab lists only that one', (await page.getByRole('row').count()) === 2)
  await page.goto(`${WEB}/admin/stock?q=linen`)
  await page.getByRole('button', { name: 'Move Linen shirt (Small, White)' }).click()
  await page.getByLabel('How many, of 8').fill('6')
  await page.getByRole('dialog').getByRole('button', { name: 'Move' }).click()
  await page.getByRole('row').filter({ hasText: 'Small, White' }).getByText('2', { exact: true }).waitFor()
  check('moved units leave the shop and are still counted', (await shirt()).variants[0].stockElsewhere === 6)
  await page.getByRole('link', { name: 'History of Linen shirt (Small, Blue)' }).click()
  await page.getByText('Wet box').waitFor()
  const history = await page.getByRole('table').innerText()
  check('the history has the damage, the sale and the first stock', /Damaged/.test(history) && /Sold in order/.test(history) && /First stock/.test(history))

  // ---- Collections
  await page.goto(`${WEB}/admin/collections/new`)
  await page.getByLabel('Name').fill('Under 1,000')
  await page.getByLabel('Add them by rule').check()
  await page.getByLabel('Rule 1', { exact: true }).selectOption({ label: 'Price is below' })
  await page.getByLabel('Rule 1 value').fill('1000')
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('link', { name: /Under 1,000/ }).waitFor()
  check('the collection found the product that fits', /1 product/.test(await page.getByRole('link', { name: /Under 1,000/ }).innerText()))
  await page.getByRole('link', { name: 'Create collection' }).click()
  await page.getByLabel('Name').fill('Summer')
  await page.getByLabel('Add a product').fill('Linen')
  await page.getByRole('option', { name: 'Linen shirt' }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('link', { name: /Summer/ }).waitFor()
  await shopper.goto(`${WEB}/store/${storeId}`)
  await shopper.getByRole('link', { name: 'Summer' }).click()
  await shopper.getByRole('heading', { name: 'Summer', level: 1 }).waitFor()
  await shopper.getByRole('link', { name: 'Choose options for Linen shirt' }).waitFor()
  check('shoppers see only what is in it', (await shopper.getByRole('button', { name: 'Add to cart' }).count()) === 0)

  // ---- Several at once, and off sale
  await page.goto(`${WEB}/admin/products`)
  await page.getByLabel('Choose Tea Mug').check()
  await page.getByRole('button', { name: 'Set status' }).click()
  await page.getByRole('dialog').getByLabel('Status').selectOption('archived')
  await page.getByRole('dialog').getByRole('button', { name: 'Set status' }).click()
  await page.getByRole('row').filter({ hasText: 'Tea Mug' }).getByText('Archived').waitFor()
  check('an archived product is no longer in the shop', (await api('GET', `${S}/products/${mug.id}`)).status === 404)
  await page.getByRole('link', { name: 'Archived 1' }).click()
  await page.getByRole('row').filter({ hasText: 'Linen shirt' }).waitFor({ state: 'detached' })
  check('the Archived tab lists it', await page.getByRole('link', { name: 'Edit Tea Mug' }).isVisible())

  // ---- From a spreadsheet: seen first, then saved
  await page.goto(`${WEB}/admin/products/import`)
  const csv = ['Handle,Title,Body (HTML),Type,Option1 Name,Option1 Value,Variant SKU,Variant Inventory Qty,Variant Price,Variant Compare At Price',
    'cap,Wool cap,<p>Warm</p>,Clothing,Size,S,CAP-S,4,900,1000', 'cap,,,,,M,CAP-M,6,900,1000', 'scarf,Red scarf,,Clothing,,,SC-1,2,700,', 'bad,No price,,Clothing,,,NP-1,2,,'].join('\n')
  await page.locator('input[type=file]').setInputFiles({ name: 'products_export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await page.getByRole('heading', { name: 'products_export.csv' }).waitFor()
  check('the preview says what is wrong before anything is saved', (await page.getByText('The product has no price').isVisible()) && (await api('GET', `${S}/catalog/products?q=cap`, { token })).json.pagination.total === 0)
  await page.getByRole('button', { name: 'Import 2 products' }).click()
  await page.getByRole('heading', { name: 'Import finished' }).waitFor()
  check('and what was saved', /2 products added/.test(await page.getByRole('status').first().innerText()), await page.getByRole('status').first().innerText())
  const cap = (await api('GET', `${S}/catalog/products?q=Wool`, { token })).json.data[0]
  check('a Shopify file keeps sizes, stock and the crossed-out price', cap?.variants.length === 2 && cap.stock === 10 && cap.actualPrice === 1000 && cap.salePrice === 900, JSON.stringify([cap?.stock, cap?.actualPrice, cap?.salePrice]))

  // ---- On a phone
  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of ['/admin/products', `/admin/products/${after.id}/edit`, '/admin/stock', '/admin/stock/history', '/admin/stock/locations', '/admin/collections', '/admin/collections/new', '/admin/products/import']) {
    await page.goto(`${WEB}${path}`)
    await page.locator('main h1').waitFor()
    await page.waitForTimeout(400)
    check(`no sideways scroll at 390: ${path.replace(after.id, ':id')}`, (await wide()) <= 0, String(await wide()))
  }
} catch (e) {
  check('the walk finished', false, e.message.split('\n').slice(0, 3).join(' '))
  await page.screenshot({ path: 'e2e/shots/look/phase3-fail.png' }).catch(() => undefined)
}
check('no page errors', problems.length === 0, problems.slice(0, 2).join('; '))
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
