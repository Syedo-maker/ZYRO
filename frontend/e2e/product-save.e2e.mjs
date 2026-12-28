// Saving a product with tags and meta fields (Prompt 12, Task 1). A shop owner reported "Could not save
// this product" for tags "badminton ,shuttlecock ,sports", meta title "yo yo honey singh" and meta
// description "sports". The values were fine: the shop had no categories yet, the form still sent the
// product, and every refusal became the same vague sentence. Now the form says what is missing, a
// refused field is named in plain words, and the reported product saves once there is a category.
//
// Setup: the backend (npm run dev or the e2e server) and `npm run dev` in the frontend, then:
//   node e2e/product-save.e2e.mjs
// Afterwards run backend/scripts/cleanup-test-data.ts (emails and slugs use the e2e- prefix).
import { chromium } from 'playwright'
import { requiredAddress } from './addresses.mjs'

const WEB = requiredAddress('WEB')
const API = `${requiredAddress('API_ROOT')}/api/v1`
const suffix = Date.now().toString(36)
const VAGUE = 'Could not save this product'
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

const email = `e2e-save-${suffix}@example.com`
const password = 'password123'
const reg = await api('POST', '/auth/register', { body: { email, password, storeName: `Save Shop ${suffix}`, storeSlug: `e2e-save-${suffix}`, currency: 'PKR' } })
const token = reg.json.accessToken
const storeId = (await api('GET', '/users/me/stores', { token })).json[0].id
const products = async () => (await api('GET', `/stores/${storeId}/products?limit=50`, { token })).json.data

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const alertText = async () => {
  const alert = page.locator('form p[role="alert"]')
  await alert.waitFor({ timeout: 10000 })
  return (await alert.innerText()).trim()
}
const openForm = async () => {
  await page.goto(`${WEB}/admin/products`)
  await page.getByRole('button', { name: '+ Add product' }).click()
  await page.locator('#title').waitFor()
}
const fillReported = async (title) => {
  await page.locator('#title').fill(title)
  await page.getByLabel('Price (MRP)').fill('1500')
  await page.locator('#stock').fill('3')
  await page.locator('#tags').fill('badminton ,shuttlecock ,sports')
  await page.locator('#seoTitle').fill('yo yo honey singh')
  await page.locator('#seoDescription').fill('sports')
}

try {
  await page.goto(`${WEB}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: /log in|sign in/i }).click()
  await page.waitForURL('**/admin/**')

  // 1. A new shop has no categories: saving says so, instead of the vague sentence.
  await openForm()
  await fillReported('Badminton Racket')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const noCategory = await alertText()
  check('with no category, saving names the category problem', /categor/i.test(noCategory) && !noCategory.includes(VAGUE), noCategory)
  check('nothing was saved without a category', (await products()).length === 0)

  // 2. With a category, the reported values save as typed, spaces before the commas included.
  const cat = await api('POST', `/stores/${storeId}/categories`, { token, body: { name: 'Sports' } })
  await openForm()
  await fillReported('Badminton Racket')
  await page.locator('#category').selectOption(cat.json.id)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  // A saved product closes the form.
  await page.locator('#title').waitFor({ state: 'detached', timeout: 15000 })
  const saved = (await products()).find((p) => p.title === 'Badminton Racket')
  check('the reported tags save without the stray spaces', JSON.stringify(saved?.tags) === '["badminton","shuttlecock","sports"]', JSON.stringify(saved?.tags))
  check('the meta title and description save', saved?.seoTitle === 'yo yo honey singh' && saved?.seoDescription === 'sports')

  // 3. A real problem names the field and what is wrong.
  await openForm()
  await page.locator('#title').fill('Shuttlecocks')
  await page.getByLabel('Price (MRP)').fill('900')
  await page.locator('#stock').fill('5')
  await page.locator('#category').selectOption(cat.json.id)
  await page.locator('#tags').fill(Array.from({ length: 11 }, (_, i) => `tag${i + 1}`).join(', '))
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const tooMany = await alertText()
  check('11 tags: the message names the tags and the limit', /tags/i.test(tooMany) && /10/.test(tooMany) && !tooMany.includes(VAGUE), tooMany)
  await page.locator('#tags').fill(`sports, ${'a'.repeat(31)}`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForFunction((old) => document.querySelector('form p[role="alert"]')?.textContent?.trim() !== old, tooMany, { timeout: 10000 })
  const tooLong = await alertText()
  check('a 31-letter tag: the message names the tag and the limit', /tag/i.test(tooLong) && /30/.test(tooLong) && !tooLong.includes(VAGUE), tooLong)
  check('nothing extra was saved', (await products()).length === 1)
} catch (err) {
  check('browser journey', false, err.message.split('\n')[0])
} finally {
  await browser.close()
}
check('no script errors', problems.length === 0, problems[0])
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
