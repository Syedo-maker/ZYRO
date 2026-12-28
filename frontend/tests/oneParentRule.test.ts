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
const shopBack = (routeMap as Record<string, unknown>).shopBack as ((pathname: string, shopName: string) => { to: string; label: string } | null) | undefined
const shopHome = (navigation as Record<string, unknown>).shopHome as ((user: { platformAdmin?: boolean } | null, stores: readonly NavStore[], active: NavStore | null, storeId: string) => string | null) | undefined

const OWNED: NavStore = { id: 's1', name: 'Chai & Clay Co.', role: 'owner', permissions: [] }
const CASHIER: NavStore = { id: 's1', name: 'Chai & Clay Co.', role: 'staff', permissions: ['pos_sell'] }
const OTHER: NavStore = { id: 's9', name: 'Lahore Lamps', role: 'owner', permissions: [] }

test('shopBack: the way back on a shop page comes from its row', () => {
  assert.equal(typeof shopBack, 'function', 'routeMap.ts exports shopBack')
  const home = { to: '/store/s1', label: 'Back to Chai & Clay Co.' }
  for (const p of ['/store/s1/products', '/store/s1/products/p1', '/store/s1/cart', '/store/s1/policies', '/store/s1/account', '/store/s1/account/login', '/store/s1/account/register', '/store/s1/checkout/success', '/store/s1/checkout/placed']) {
    assert.deepEqual(shopBack!(p, 'Chai & Clay Co.'), home, p)
  }
  assert.deepEqual(shopBack!('/store/s1/checkout', 'Chai & Clay Co.'), { to: '/store/s1/cart', label: 'Back to cart' })
  assert.deepEqual(shopBack!('/store/s1/account/orders/o1', 'Chai & Clay Co.'), { to: '/store/s1/account', label: 'Back to your orders' })
  assert.equal(shopBack!('/store/s1', 'Chai & Clay Co.'), null, 'the shop home needs none')
  assert.equal(shopBack!('/admin/orders', 'Chai & Clay Co.'), null, 'only shop pages')
})

test('the end of checkout leads back to the shop, and the way on is still written down', () => {
  for (const p of ['/store/s1/checkout/success', '/store/s1/checkout/placed']) {
    const entry = findRoute(p)!.entry as routeMap.RouteEntry & { next?: string }
    assert.deepEqual(entry.back, { kind: 'shop' }, p)
    assert.ok(entry.next && /shopping$/.test(entry.next), `${p} keeps its "... shopping" link as the way on`)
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

test('the "Shop home" breadcrumbs take their address from the route map', () => {
  const bad: string[] = []
  for (const f of shopFiles) {
    const lines = readFileSync(f, 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (line.trim() === 'Shop home' && /to=\{`\/store\//.test(lines[i - 1] ?? '')) bad.push(`${rel(f)}:${i}`)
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
