// The shared route map (lib/routeMap.ts): one row for every page in App.tsx, every fixed parent is a
// real page, and following the way back always ends at a home page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTE_MAP, findRoute, dashboardBack, fill, matchPattern, type RouteEntry } from '../src/lib/routeMap.ts'
import { backLabel } from '../src/lib/navigation.ts'

/** Every route path in App.tsx, with nested paths joined to their parent (index routes take the parent's path). */
function appRoutes(): string[] {
  const src = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const stack: string[] = []
  const out: string[] = []
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('</Route>')) {
      stack.pop()
      continue
    }
    const m = line.match(/<Route\s+(index|path="([^"]*)")/)
    if (!m) continue
    const parent = stack[stack.length - 1] ?? ''
    const own = m[1] === 'index' ? '' : m[2]
    const full = own.startsWith('/') || !parent ? own : own === '' ? parent : `${parent}/${own}`
    out.push(full || parent)
    if (line.endsWith('}>')) stack.push(full)
  }
  return out
}

test('every page in App.tsx has exactly one row in the route map, and no row is left over', () => {
  const routes = appRoutes()
  assert.ok(routes.length >= 50, `found only ${routes.length} routes; the App.tsx reader may be broken`)
  const rows = ROUTE_MAP.map((r) => r.path)
  assert.equal(new Set(rows).size, rows.length, 'a path appears twice in the route map')
  for (const r of routes) assert.ok(rows.includes(r), `App.tsx has ${r} but the route map does not`)
  for (const r of rows) assert.ok(routes.includes(r), `the route map has ${r} but App.tsx does not`)
})

test('every "Back to ..." label reads the same way', () => {
  for (const r of ROUTE_MAP) {
    if (r.back.kind === 'fixed') assert.match(r.back.label, /^Back to [A-Za-z]/, r.path)
    if (r.back.kind === 'none') assert.ok(r.back.why.length > 5, `${r.path} says why it needs no way back`)
  }
})

/** Where a row leads, as a page in the table (with sample params), or null for a home page. */
function parentOf(entry: RouteEntry): string | null {
  const sample = fill(entry.path.replace(/\/\*$/, '/x'), { storeId: 's1', productId: 'p1', orderId: 'o1', id: 'i1', slug: 'shop' })
  const back = entry.back
  switch (back.kind) {
    case 'none':
      return null
    case 'fixed':
      return fill(back.to, matchPattern(entry.path, sample) ?? {})
    case 'landing':
      return '/'
    case 'own-home':
      return '/shop'
    case 'store-home':
      return entry.path === '/admin/dashboard' ? null : '/admin/dashboard'
    case 'dashboard-fallback':
      return '/admin/dashboard'
    case 'shop':
      return '/store/s1'
    case 'tabs':
      return '/pos/s1'
    case 'error-home':
      return '/'
  }
}

test('every way back leads to a real page, and following it always ends at a home page', () => {
  for (const start of ROUTE_MAP) {
    let entry: RouteEntry = start
    const seen = new Set<string>()
    for (let step = 0; ; step++) {
      assert.ok(step < 6, `${start.path}: the way back goes round in circles`)
      const next = parentOf(entry)
      if (next === null) break
      const found = findRoute(next)
      assert.ok(found, `${start.path}: leads to ${next}, which is not a page`)
      assert.notEqual(found.entry.area, 'error', `${start.path}: leads to ${next}, which is a "not found" page`)
      assert.ok(!seen.has(found.entry.path), `${start.path}: comes back to ${found.entry.path}`)
      seen.add(found.entry.path)
      entry = found.entry
    }
  }
})

test('an address finds the closest row', () => {
  const at = (p: string) => findRoute(p)?.entry.path
  assert.equal(at('/store/s1'), '/store/:storeId')
  assert.equal(at('/store/s1/products/p1'), '/store/:storeId/products/:productId')
  assert.equal(at('/store/s1/no-such-page'), '/store/:storeId/*')
  assert.equal(at('/admin/platform/plan-requests/review'), '/admin/platform/plan-requests/review')
  assert.equal(at('/admin/platform/plan-requests/abc'), '/admin/platform/plan-requests/:id')
  assert.equal(at('/admin/nothing'), '/admin/*')
  assert.equal(at('/pos/s1/history'), '/pos/:storeId/history')
  assert.equal(at('/pos/login'), '/pos/login')
  assert.equal(at('/no/such/page'), '*')
  assert.equal(at('/products/'), '*')
})

test('the dashboard way back comes from the table, in the same words as backLabel', () => {
  // Home and every other sidebar page are one click away already; the register is not a dashboard page.
  for (const home of ['/admin/dashboard', '/admin/products']) assert.equal(dashboardBack('/admin/orders', home), null)
  assert.deepEqual(dashboardBack('/admin/orders', '/pos/s1'), { to: '/pos/s1', label: backLabel('/pos/s1') })
  assert.equal(dashboardBack('/admin/dashboard', '/admin/dashboard'), null)
  assert.equal(dashboardBack('/admin/orders', null), null)
  assert.deepEqual(dashboardBack('/admin/platform/nothing', '/admin/dashboard'), { to: '/admin/platform', label: 'Back to Platform' })
  assert.deepEqual(dashboardBack('/admin/nothing', '/admin/dashboard'), { to: '/admin/dashboard', label: 'Back to dashboard' })
  assert.equal(dashboardBack('/store/s1/cart', '/admin/dashboard'), null, 'only dashboard pages')
})

test('the shop rows: inner pages go back to the shop, checkout to the cart, an order to the orders', () => {
  const back = (p: string) => findRoute(p)?.entry.back
  for (const p of ['/store/s1/products', '/store/s1/products/p1', '/store/s1/cart', '/store/s1/policies', '/store/s1/account', '/store/s1/account/login', '/store/s1/account/register']) {
    assert.deepEqual(back(p), { kind: 'shop' }, p)
  }
  assert.deepEqual(back('/store/s1/checkout'), { kind: 'fixed', to: '/store/:storeId/cart', label: 'Back to cart' })
  assert.deepEqual(back('/store/s1/account/orders/o1'), { kind: 'fixed', to: '/store/:storeId/account', label: 'Back to your orders' })
})

test('the product form has its own addresses, and both lead back to Products', () => {
  for (const path of ['/admin/products/new', '/admin/products/64b000000000000000000001/edit']) {
    const found = findRoute(path)
    assert.ok(found, `${path} has a row`)
    assert.equal(found.entry.area, 'dashboard', path)
    assert.deepEqual(found.entry.back, { kind: 'fixed', to: '/admin/products', label: 'Back to products' }, path)
  }
  assert.equal(findRoute('/admin/products/new')?.entry.path, '/admin/products/new', '"new" is never read as a product id')
})
