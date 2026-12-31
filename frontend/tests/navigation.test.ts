// Where the logo, the account menu and "Back to dashboard" lead (src/lib/navigation.ts, Prompt 9, Issue 3),
// and that they can only ever point at the signed-in user's own stores.
//
// Run: npm test

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminParent, backLabel, browsingHome, browsingMessage, dashboardPathFor, homeLabel, homePath, isCashierOnly, menuLabel, ownStore, pickActiveStore, homeAfterLogin, PLATFORM_LINKS, type NavStore } from '../src/lib/navigation.ts'
import { endSentence } from '../src/lib/text.ts'

const OWNED: NavStore = { id: 'store-a', name: 'Chai & Clay Co.', role: 'owner', permissions: ['products_write', 'orders_write', 'analytics_read', 'pos_sell'] }
const MANAGED: NavStore = { id: 'store-b', name: 'Lahore Lamps', role: 'staff', permissions: ['pos_sell', 'refunds', 'discounts_write', 'analytics_read', 'orders_write', 'products_write'] }
const CASHIER: NavStore = { id: 'store-c', name: 'Corner Shop', role: 'staff', permissions: ['pos_sell'] }

test('signed out, the logo goes to the landing page', () => {
  assert.equal(homePath(null, []), '/')
})

test('the owner and a Manager go to the dashboard, a Cashier to their register', () => {
  assert.equal(homePath({}, [OWNED]), '/admin/dashboard')
  assert.equal(homePath({}, [MANAGED]), '/admin/dashboard')
  assert.equal(homePath({}, [CASHIER]), '/pos/store-c')
  assert.equal(isCashierOnly(CASHIER), true)
  assert.equal(isCashierOnly(MANAGED), false)
  assert.equal(isCashierOnly(OWNED), false)
})

test('a platform admin with no store goes to Platform; with a store, to that store', () => {
  assert.equal(homePath({ platformAdmin: true }, []), '/admin/platform')
  assert.equal(homePath({ platformAdmin: true }, [OWNED]), '/admin/dashboard')
})

test('a shopper with no store goes to the shop directory', () => {
  assert.equal(homePath({}, []), '/shop')
})

test('the active store decides the home when the user has several', () => {
  assert.equal(homePath({}, [OWNED, CASHIER], CASHIER), '/pos/store-c')
  assert.equal(dashboardPathFor(OWNED), '/admin/dashboard')
})

test('labels say where each link goes', () => {
  assert.equal(homeLabel('/admin/dashboard'), 'Go to dashboard')
  assert.equal(homeLabel('/admin/platform'), 'Go to Platform')
  assert.equal(homeLabel('/pos/store-c'), 'Go to the register')
  assert.equal(homeLabel('/shop'), 'Browse shops')
  assert.equal(menuLabel('/admin/dashboard'), 'Dashboard')
  assert.equal(menuLabel('/pos/store-c'), 'Register')
})

test('tenant isolation: "Back to dashboard" only appears on the user\'s own store', () => {
  // The owner of store A looking at store B (someone else's shop) gets nothing.
  assert.equal(ownStore([OWNED], 'store-b'), null)
  assert.equal(ownStore([OWNED], 'store-a'), OWNED)
  // A shopper or a visitor never does.
  assert.equal(ownStore([], 'store-a'), null)
  assert.equal(ownStore([OWNED], undefined), null)
  assert.equal(ownStore([OWNED], ''), null)
  // Staff only for the store they work at.
  assert.equal(ownStore([CASHIER], 'store-c'), CASHIER)
  assert.equal(ownStore([CASHIER], 'store-a'), null)
})

test('tenant isolation: the store switcher can only pick one of the user\'s own stores', () => {
  // A remembered id from another account on this browser, or someone else's store, falls back to the first own store.
  assert.equal(pickActiveStore([OWNED, MANAGED], 'store-c'), OWNED)
  assert.equal(pickActiveStore([OWNED, MANAGED], 'store-b'), MANAGED)
  assert.equal(pickActiveStore([OWNED], null), OWNED)
  assert.equal(pickActiveStore([], 'store-a'), null)
})

test('a shop name that ends in a full stop does not get a second one', () => {
  assert.equal(`Welcome back to ${endSentence('Chai & Clay Co.')}`, 'Welcome back to Chai & Clay Co.')
  assert.equal(`Welcome back to ${endSentence('Lahore Lamps')}`, 'Welcome back to Lahore Lamps.')
  assert.equal(endSentence('Wow!'), 'Wow!')
})

test('after logging in, owner and Manager start at the dashboard and a Cashier at their register', () => {
  assert.equal(homeAfterLogin([OWNED], null), '/admin/dashboard')
  assert.equal(homeAfterLogin([MANAGED], null), '/admin/dashboard')
  assert.equal(homeAfterLogin([CASHIER], null), '/pos/store-c')
  assert.equal(homeAfterLogin([], null), null)
  // Staff who look after products but not the figures start at Products, the page they can use.
  assert.equal(homeAfterLogin([{ id: 'store-d', name: 'Stock Room', role: 'staff', permissions: ['products_write'] }], null), '/admin/products')
  // The store they would be shown decides: an owner who also works a till elsewhere keeps the dashboard.
  assert.equal(homeAfterLogin([OWNED, CASHIER], null), '/admin/dashboard')
  assert.equal(homeAfterLogin([OWNED, CASHIER], 'store-c'), '/pos/store-c')
  // A remembered id that is not one of their stores never leads to someone else's store.
  assert.equal(homeAfterLogin([CASHIER], 'store-x'), '/pos/store-c')
  assert.equal(homeAfterLogin([OWNED], 'store-c'), '/admin/dashboard')
})

// The way back (December 2026): plain "Back to ..." words, fixed addresses, and only for the right people.
test('every "Back to" label says where it goes', () => {
  assert.equal(backLabel('/'), 'Back to the home page')
  assert.equal(backLabel('/shop'), 'Back to all shops')
  assert.equal(backLabel('/admin/platform'), 'Back to Platform')
  assert.equal(backLabel('/pos/store-c'), 'Back to the register')
  assert.equal(backLabel('/admin/dashboard'), 'Back to dashboard')
  assert.equal(backLabel('/admin/products'), 'Back to products')
})

test('the browsing bar: Platform for a platform admin, the dashboard or register for staff, nothing for a visitor or shopper', () => {
  assert.equal(browsingHome(null, []), null)
  assert.equal(browsingHome({}, []), null)
  assert.equal(browsingHome({ platformAdmin: true }, []), '/admin/platform')
  assert.equal(browsingHome({}, [OWNED]), '/admin/dashboard')
  assert.equal(browsingHome({}, [MANAGED]), '/admin/dashboard')
  assert.equal(browsingHome({}, [CASHIER]), '/pos/store-c')
  assert.match(browsingMessage(true), /platform admin/)
  assert.doesNotMatch(browsingMessage(false), /admin/)
})

test('the platform admin menu: Platform, Feedback inbox and Security, all inside /admin/platform', () => {
  assert.deepEqual(PLATFORM_LINKS.map((l) => l.label), ['Platform', 'Feedback inbox', 'Security'])
  assert.ok(PLATFORM_LINKS.every((l) => l.to.startsWith('/admin/platform')))
  assert.ok(PLATFORM_LINKS.every((l) => !/[\u2013\u2014]/.test(l.label)))
})

test('sidebar pages need no way back; inner pages have a fixed parent; a Cashier always gets the register', () => {
  const dash = '/admin/dashboard'
  assert.equal(adminParent('/admin/dashboard', dash), null)
  assert.equal(adminParent('/admin/products', dash), null)
  assert.equal(adminParent('/admin/orders/', dash), null)
  assert.deepEqual(adminParent('/admin/orders/o1', dash), { to: '/admin/orders', label: 'Back to orders' })
  assert.deepEqual(adminParent('/admin/upgrade', dash), { to: '/admin/billing', label: 'Back to plan and billing' })
  // A staff member whose home is the products page, and a Cashier whose home is the register.
  assert.equal(adminParent('/admin/products', '/admin/products'), null)
  assert.equal(adminParent('/admin/orders', '/admin/products'), null)
  assert.deepEqual(adminParent('/admin/orders', '/pos/store-c'), { to: '/pos/store-c', label: 'Back to the register' })
})

test('platform pages lead back up the platform pages, never into a store', () => {
  assert.equal(adminParent('/admin/platform', null), null)
  assert.equal(adminParent('/admin/platform', '/admin/dashboard'), null)
  for (const p of ['/admin/platform/feedback', '/admin/platform/security', '/admin/platform/plan-requests']) {
    assert.deepEqual(adminParent(p, '/admin/dashboard'), { to: '/admin/platform', label: 'Back to Platform' })
  }
  assert.deepEqual(adminParent('/admin/platform/feedback/abc', null), { to: '/admin/platform/feedback', label: 'Back to Feedback inbox' })
  assert.deepEqual(adminParent('/admin/platform/plan-requests/abc', null), { to: '/admin/platform/plan-requests', label: 'Back to plan payments' })
  assert.deepEqual(adminParent('/admin/platform/plan-requests/review', null), { to: '/admin/platform/plan-requests', label: 'Back to plan payments' })
})

// ---- Who sees "Start your store" (Prompt 15, item 6): only someone the sign-up page lets in.
test('canStartStore: a visitor and a shopper with no store can open sign-up', async () => {
  const { canStartStore } = await import('../src/lib/navigation.ts')
  assert.equal(canStartStore(null, []), true)
  assert.equal(canStartStore({}, []), true)
})

test('canStartStore: an owner, staff member or platform admin is sent home by sign-up, so is never offered it', async () => {
  const { canStartStore } = await import('../src/lib/navigation.ts')
  assert.equal(canStartStore({}, [OWNED]), false)
  assert.equal(canStartStore({}, [MANAGED]), false)
  assert.equal(canStartStore({}, [CASHIER]), false)
  assert.equal(canStartStore({ platformAdmin: true }, []), false)
})
