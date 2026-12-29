# Route map and way back (December 2026)

This is every page of the ZYRO web app, the part of the app it belongs to, and how a person gets back from it. The tables below are made from the shared route table in code, `frontend/src/lib/routeMap.ts`, so this page and the app say the same thing.

## The rule

- Every inner page has one plain "Back to ..." link to a fixed parent page. It is a real link with a fixed address, never the browser history, so it works after a refresh, in a new tab and from the keyboard. It is at least 44 px tall on a 390 px phone.
- A home page needs no way back: the landing page, all shops (for a shopper), a shop's home, the dashboard (owner, Manager), the register (Cashier) and Platform (platform admin).
- In a shop, every page whose parent is the shop's home says "Back to <shop name>", for every role.
- On someone else's shop, staff and the platform admin also get a bar with "Back to all shops" and their own home link. On their own shop the bar has one link back to the dashboard or register. Visitors and shoppers get no bar, only "All shops" in the shop header.

## Where the table is used

| Part | What it does |
|---|---|
| `frontend/src/lib/routeMap.ts` | The table: one row per page, with its area and its way back. |
| `adminParent` in `frontend/src/lib/navigation.ts` | The "Back to ..." link above every dashboard and Platform page now comes from the table. |
| `frontend/tests/routeMap.test.ts` | Checks that every `<Route>` in `App.tsx` has exactly one row and no row is left over, that every fixed parent is a real page, and that following the way back always ends at a home page. |
| `frontend/e2e/route-crawl.e2e.mjs` | Signs in as each role and follows every link: the way back on each page, forward then back, and no link to a page the role cannot open. |
| `frontend/e2e/route-map.e2e.mjs` | Opens the pages as a visitor, shopper, owner, Cashier and platform admin, at 1280 px and 390 px, and checks the link on screen matches the row. |

When a page is added to `App.tsx`, the unit test fails until the page has a row in the table.

## The pages

### Public

| Address | Page | Way back |
|---|---|---|
| `/` | Landing page | None needed: the home page for visitors. |
| `/shop` | All shops | None needed: home for shoppers; visitors get "Back to the home page", staff and admin the "Your home" bar. |
| `/s/:slug` | Short shop link | None needed: opens the shop at once. |
| `/dev/styleguide` | Style guide (development only) | None needed: not in the production build. |

### Sign-in pages

| Address | Page | Way back |
|---|---|---|
| `/login` | Log in | "Back to the home page" to / |
| `/register` | Start your free shop | "Back to the home page" to / |
| `/forgot-password` | Forgot password | "Back to the home page" to / |
| `/reset-password` | Reset password | "Back to the home page" to / |
| `/platform-admin/recover` | Platform admin recovery | "Back to the home page" to / |
| `/unsubscribe` | Unsubscribe | "Back to the home page" to / |
| `/pos/login` | Register log in | "Back to the home page" to / |

### Legal pages

| Address | Page | Way back |
|---|---|---|
| `/terms` | Terms of Service | Back to the person's own home: "Back to the home page" (visitor), "Back to all shops" (shopper), "Back to dashboard" (owner, Manager), "Back to the register" (Cashier), "Back to Platform" (platform admin) |
| `/privacy` | Privacy Policy | Back to the person's own home: "Back to the home page" (visitor), "Back to all shops" (shopper), "Back to dashboard" (owner, Manager), "Back to the register" (Cashier), "Back to Platform" (platform admin) |
| `/contact` | Contact | Back to the person's own home: "Back to the home page" (visitor), "Back to all shops" (shopper), "Back to dashboard" (owner, Manager), "Back to the register" (Cashier), "Back to Platform" (platform admin) |

### Store dashboard

| Address | Page | Way back |
|---|---|---|
| `/admin` | Dashboard (opens Products) | None needed: opens Products at once. |
| `/admin/dashboard` | Dashboard | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/products` | Products | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/products/new` | Add a product | "Back to products" to /admin/products |
| `/admin/products/:productId/edit` | Edit a product | "Back to products" to /admin/products (an id this store does not have shows "Product not found") |
| `/admin/categories` | Categories | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/orders` | Orders | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/marketing` | Marketing | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/reviews` | Reviews | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/team` | Team | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/billing` | Plan and billing | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/payments` | Payments | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/voice-notes` | Voice notes | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/settings` | Settings | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/theme` | Theme Studio | "Back to dashboard" (owner, Manager) or "Back to the register" (Cashier); none on that home itself |
| `/admin/upgrade` | Upgrade to Pro | "Back to plan and billing" to /admin/billing |

### Platform (platform admin)

| Address | Page | Way back |
|---|---|---|
| `/admin/platform` | Platform | None needed: the home page for a platform admin. |
| `/admin/platform/plan-requests` | Plan payments | "Back to Platform" to /admin/platform |
| `/admin/platform/plan-requests/review` | Review a plan payment from a link | "Back to plan payments" to /admin/platform/plan-requests |
| `/admin/platform/plan-requests/:id` | One plan payment | "Back to plan payments" to /admin/platform/plan-requests |
| `/admin/platform/feedback` | Feedback inbox | "Back to Platform" to /admin/platform |
| `/admin/platform/feedback/:id` | One feedback message | "Back to Feedback inbox" to /admin/platform/feedback |
| `/admin/platform/security` | Security | "Back to Platform" to /admin/platform |

### Register (point of sale)

| Address | Page | Way back |
|---|---|---|
| `/pos` | Register (picks the store) | None needed: opens the register, or the till login when signed out. |
| `/pos/:storeId` | Register | None needed: the home page for a Cashier. |
| `/pos/:storeId/history` | Sales history | The tab bar: "Register", "Sales", "Daily summary" |
| `/pos/:storeId/summary` | Daily summary | The tab bar: "Register", "Sales", "Daily summary" |

### A shop

| Address | Page | Way back |
|---|---|---|
| `/store/:storeId` | Shop home | None needed: the shop home; "All shops" is in the header. |
| `/store/:storeId/products` | All products, a category or search | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/products/:productId` | Product | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/account` | Your orders | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/account/login` | Shop sign-in | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/account/register` | Shop sign-up | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/account/orders/:orderId` | One order | "Back to your orders" to /store/:storeId/account |
| `/store/:storeId/cart` | Cart | "Back to <shop name>" to /store/:storeId |
| `/store/:storeId/checkout` | Checkout | "Back to cart" to /store/:storeId/cart |
| `/store/:storeId/checkout/success` | Card payment result | "Continue shopping" (the end of checkout) |
| `/store/:storeId/checkout/placed` | Order placed | "Keep shopping" (the end of checkout) |
| `/store/:storeId/policies` | Shop policies | "Back to <shop name>" to /store/:storeId |

### Not found pages

| Address | Page | Way back |
|---|---|---|
| `*` | Page not found | The 404 button: the shop ("Back to the shop"), the register, the person's home, or the landing page |
| `/admin/*` | Dashboard page not found | Under /admin/platform: "Back to Platform"; else as a dashboard page |
| `/pos/:storeId/*` | Register page not found | The 404 button: the shop ("Back to the shop"), the register, the person's home, or the landing page |
| `/store/:storeId/*` | Shop page not found | The 404 button: the shop ("Back to the shop"), the register, the person's home, or the landing page |


## Gaps before and after Prompt 15

Each line is one automatic check run on the code from before Prompt 15 (0a2771c) and on the code after it.

| What was checked | Before | After | Fixed in |
|---|---|---|---|
| Crawl, every role: links that lead to a page the role cannot open | 10 | 0 | #131 |
| Crawl, every role: way back missing or wrong | 0 | 0 | (already right after Prompt 14) |
| Crawl, every role: forward then back (97 pages after) | 0 | 0 | checks added in #134 |
| Crawl, every role: links to a page that only says "needs permission" | 0 | 0 | check added in #134 |
| Product page way back row ("Back to <shop name>", "Back to all shops", own home) and order pages, failed checks | 41 | 0 | #129 |
| One shared rule (unit test: shop pages, top bar and breadcrumbs read routeMap.ts), failed checks | 7 | 0 | #132 |
| Product form has its own address (/admin/products/new, /admin/products/<id>/edit), failed checks | 29 | 0 | #133 |
| A page opened from a link starts at the top on a phone, failed checks | 4 | 0 | #135, rolled back by #136, put back in #138 |

In the crawl, rows reached by following links: 38 of 57. The rest are opened by address or by a button (for example the product form, a short shop link, the 404 pages) and are checked by `route-map.e2e.mjs`, which opens every row directly as each role at 1280 px and 390 px.

## Shazam: the top of a product page, before and after

Each role went to /shop, clicked the shop "Shazam", then clicked one of its products. "Top bar" is the bar at the very top for staff and the platform admin on someone else's shop. Shazam was made on the temporary copy with one product; the owner, Manager and Cashier are the demo store's accounts.

| Role | Width | Before (code at 0a2771c) | After (Prompt 15) |
|---|---|---|---|
| Owner | 1280 px | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to dashboard". |
| Owner | 390 px | Opens 34 px down. Top bar: off screen. Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to dashboard". |
| Manager | 1280 px | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to dashboard". |
| Manager | 390 px | Opens 34 px down. Top bar: off screen. Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to dashboard". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to dashboard". |
| Cashier | 1280 px | Opens at the top. Top bar: "Back to all shops", "Back to the register". Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to the register". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to the register". |
| Cashier | 390 px | Opens 34 px down. Top bar: off screen. Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to the register". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to the register". |
| Platform admin | 1280 px | Opens at the top. Top bar: "Back to all shops", "Back to Platform". Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to Platform". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to Platform". |
| Platform admin | 390 px | Opens 34 px down. Top bar: off screen. Above the title: "Back to Shazam". | Opens at the top. Top bar: "Back to all shops", "Back to Platform". Way back row above the title: "Back to Shazam", "Back to all shops", "Back to Platform". |

The full table, a tree per role and screenshots are in the presentation pack (ROUTE_MAP.md).

## Gaps found and what was done

Fixed (December 2026):

1. Staff and the platform admin on someone else's shop could not get back to the shop list. They now see "Back to all shops" first, then their own home link (PR #126).
2. Product and category pages had only the breadcrumb, and the other inner shop pages said "Back to the shop" without naming it. They now say "Back to <shop name>" (PR #127).
3. The register's section tabs ("Register", "Sales", "Daily summary") were about 36 px tall on a phone. They are now 44 px (this PR).
4. The dashboard's way back was a list of hand-written rules. It now comes from the shared table (this PR).
5. The product form had no address of its own: a refresh, a new tab or the back button closed it. It now opens at /admin/products/new and /admin/products/<id>/edit, with "Back to products" from the table (Prompt 15).
6. A page opened from a link kept the old page's scroll: on a phone a product tapped low on a shop's page opened with "Back to <shop name>" off screen. A link now opens the next page at the top; the back button keeps its place (Prompt 15). It first went in with #135 and was rolled back by #136 after one live check run failed 2 owner checks at 390 px. On the test ports those 2 checks then passed 10 of 10 with the change and 10 of 10 without it, so it was put back in #138.

Still open (small, not changed before the presentation):

1. The 404 page inside a shop says "Back to the shop", not the shop's name. The 404 page is shared by the whole app and does not load the shop.
2. A shop name with a single word of about 45 letters or more is wider than the shop header on a 390 px phone. Names made of normal words wrap.
3. The end of checkout (order placed, card payment result) has "Keep shopping" or "Continue shopping" instead of a "Back to ..." link. This is on purpose: going back into a finished checkout makes no sense, and these pages hold the receipt and payment forms, which were not touched.

## Fixed issue (not navigation): signed out after a refresh

A page could show the signed-out view because the next `/api/v1/auth/refresh` call returned 401. It was first noticed with the same account signed in twice, but that was not the cause. Every refresh rotated the token and deleted the old one at once, and the browser could be left holding the deleted one:

1. The page changed while the refresh answer was on its way: the server had rotated the token, but the new cookie was never stored. The browser specs change pages quickly, so they hit this.
2. Two tabs of one browser refreshed at the same moment with the same cookie: one of them lost.

Now a rotated token keeps working for 30 seconds, then never again, and a sign-out ends it at once (`auth.service.ts`, December 2026). `e2e/auth-refresh-race.e2e.mjs` tries both cases in a real browser, and `tests/integration/phase1.test.ts` checks the 30 seconds, the replay after them, two refreshes at once and the sign-out.
