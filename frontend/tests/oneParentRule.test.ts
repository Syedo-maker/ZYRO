// One shared rule (Prompt 15, item 8): a page's parent is written in one place, the route map
// (lib/routeMap.ts). The shop pages, the storefront's top bar and the breadcrumbs read it, and no
// page builds its own "Back to ..." address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as routeMap from '../src/lib/routeMap.ts'
import * as navigation from '../src/lib/navigation.ts'
import type { NavStore } from '../src/lib/navigation.ts'

const { findRoute } = routeMap
const shopBack = (routeMap as Record<string, unknown>).shopBack as ((pathname: string, list?: string) => { to: string; label: string } | null) | undefined
const shopHome = (navigation as Record<string, unknown>).shopHome as ((user: { platformAdmin?: boolean } | null, stores: readonly NavStore[], active: NavStore | null, storeId: string) => string | null) | undefined

const OWNED: NavStore = { id: 's1', name: 'Chai & Clay Co.', role: 'owner', permissions: [] }
const CASHIER: NavStore = { id: 's1', name: 'Chai & Clay Co.', role: 'staff', permissions: ['pos_sell'] }
const OTHER: NavStore = { id: 's9', name: 'Lahore Lamps', role: 'owner', permissions: [] }

test('shopBack: only checkout, one order and a product opened from a list have a back button', () => {
  assert.equal(typeof shopBack, 'function', 'routeMap.ts exports shopBack')
  for (const p of ['/store/s1', '/store/s1/products', '/store/s1/cart', '/store/s1/policies', '/store/s1/account', '/store/s1/account/login', '/store/s1/checkout/placed', '/store/s1/checkout/success', '/admin/orders']) {
    assert.equal(shopBack!(p), null, p)
  }
  assert.deepEqual(shopBack!('/store/s1/checkout'), { to: '/store/s1/cart', label: 'Back to cart' })
  assert.deepEqual(shopBack!('/store/s1/account/orders/o1'), { to: '/store/s1/account', label: 'Back to your orders' })
})

test('a product goes back to the list as the shopper left it, and has no back button when opened from a link', () => {
  assert.equal(shopBack!('/store/s1/products/p1'), null)
  assert.deepEqual(shopBack!('/store/s1/products/p1', '/products?q=mug&page=2'), { to: '/store/s1/products?q=mug&page=2', label: 'Back to results' })
  assert.equal(shopBack!('/store/s1/products/p1', ''), null, 'the trail above the product already says All products')
})

test('the end of checkout has a way on', () => {
  for (const p of ['/store/s1/checkout/success', '/store/s1/checkout/placed']) {
    assert.match(findRoute(p)!.entry.next ?? '', /shopping$/, p)
  }
})

test('shopHome: the person\'s own home from a shop, one rule for the top bar and the product page', () => {
  assert.equal(typeof shopHome, 'function', 'navigation.ts exports shopHome')
  assert.equal(shopHome!(null, [], null, 's1'), null, 'a visitor has none')
  assert.equal(shopHome!({}, [], null, 's1'), null, 'a shopper is home in the shop list')
  assert.equal(shopHome!({}, [OWNED], OWNED, 's1'), '/admin/dashboard', 'own shop: its dashboard')
  assert.equal(shopHome!({}, [CASHIER], CASHIER, 's1'), '/pos/s1', 'own shop, Cashier: the register')
  assert.equal(shopHome!({}, [OTHER], OTHER, 's1'), '/admin/dashboard', 'someone else\'s shop: their own home')
  assert.equal(shopHome!({ platformAdmin: true }, [], null, 's1'), '/admin/platform')
})

test('one copy of the "Back to ..." words: navigation.ts and routeMap.ts give the same label', () => {
  for (const p of ['/', '/shop', '/admin/platform', '/pos/s1', '/admin/products', '/admin/dashboard']) {
    assert.equal(navigation.backLabel(p), (routeMap as Record<string, (p: string) => string>).backLabel?.(p), p)
  }
  assert.doesNotMatch(readFileSync(new URL('../src/lib/routeMap.ts', import.meta.url), 'utf8'), /function storeHomeLabel/)
})

/** Every .tsx file under a folder. */
function tsx(dir: URL): string[] {
  const out: string[] = []
  for (const f of readdirSync(dir)) {
    const u = new URL(f, dir)
    if (statSync(u).isDirectory()) out.push(...tsx(new URL(`${f}/`, dir)))
    else if (f.endsWith('.tsx')) out.push(fileURLToPath(u))
  }
  return out
}
const SRC = new URL('../src/', import.meta.url)
const shopFiles = [...tsx(new URL('pages/storefront/', SRC)), ...tsx(new URL('components/nav/', SRC))]
const rel = (f: string) => f.replace(/\\/g, '/').replace(/^.*\/src\//, 'src/')

test('no shop page or nav component builds a "Back to ..." address by hand', () => {
  const bad: string[] = []
  for (const f of shopFiles) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/<BackLink\b[^>]*\bto=\{`/.test(line)) bad.push(`${rel(f)}:${i + 1}`)
    })
  }
  assert.deepEqual(bad, [])
})

test('the storefront top bar and the product page work out the person\'s home in one place (shopHome)', () => {
  // The account menu's "switch store" is a way on to another store's dashboard, not a way back.
  const bad: string[] = []
  for (const f of shopFiles.filter((f) => !/AccountMenu\.tsx$/.test(f))) {
    if (/\b(dashboardPathFor|browsingHome)\(/.test(readFileSync(f, 'utf8'))) bad.push(rel(f))
  }
  assert.deepEqual(bad, [])
})

test('one header and one footer: only components/frame draws them, besides the dashboard and the register', () => {
  const allowed = /src\/(components\/(frame|ui)\/|pages\/(admin|pos)\/)/
  const bad = tsx(SRC).map((f) => [rel(f), readFileSync(f, 'utf8')] as const)
    .filter(([f, text]) => !allowed.test(f) && /<footer\b|<header\b[^>]*\b(sticky|fixed)\b/.test(text))
    .map(([f]) => f)
  assert.deepEqual(bad, [])
})
