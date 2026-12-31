# Every page and its way back

This is every page of the ZYRO web app and how a person gets back from it. The tables are made from `frontend/src/lib/routeMap.ts`, so this page and the app say the same thing.

## The rule

**If the header already takes you there, there is no back button.**

- The logo leads to the person's own home: the home page (visitor), all shops (shopper), the dashboard (owner, Manager), the register (Cashier) or Platform (platform admin).
- In a shop, the shop's name leads to the shop's home. The menu, search and cart are beside it.
- In the dashboard, a page that is in the sidebar has no back button. A page inside another one (one order, the product form) goes back to it, with its search and filters kept.
- A back button stays where it saves work: checkout ("Back to cart"), one order ("Back to your orders") and a product opened from a search ("Back to results").
- Above every shop there is a thin black ZYRO bar with "Browse shops". People who work on ZYRO also get the way to their own home there.
- A back button is always a real link with a fixed address, first on the page, on the left, at least 44 px tall.

## Where the table is used

| Part | What it does |
|---|---|
| `frontend/src/lib/routeMap.ts` | The table: one row per page. |
| `dashboardBack`, `shopBack` in the same file | Give the back button of a page. The dashboard frame and the shop frame draw it, no page builds its own. |
| `frontend/tests/routeMap.test.ts`, `oneParentRule.test.ts` | Every `<Route>` has exactly one row, every parent is a real page, and only `components/frame` draws a header or a footer. |
| `frontend/e2e/way-back.e2e.mjs` | The rule on screen, for each role, at 1280 px and 390 px. |
| `frontend/e2e/route-map.e2e.mjs` | Opens the pages as each role and compares them with the table. |
| `frontend/e2e/route-crawl.e2e.mjs` | Signs in as each role and follows every link, forward and back. |

When a page is added to `App.tsx`, the unit test fails until the page has a row in the table.

## The pages

### Public

| Address | Page | Way back |
|---|---|---|
| `/` | Landing page | None: the home page for visitors |
| `/shop` | All shops | None: the logo and the links in the header |
| `/s/:slug` | Short shop link | None: opens the shop at once |
| `/track/:token` | Track an order | None: opened from an email or a message; the shop name leads to the shop |
| `/dev/styleguide` | Style guide (development only) | None: not in the production build |

### Log in and sign up

| Address | Page | Way back |
|---|---|---|
| `/login` | Log in | None: the logo and the links in the header |
| `/register` | Start your free shop | None: the logo and the links in the header |
| `/forgot-password` | Forgot password | None: the logo and the links in the header |
| `/reset-password` | Reset password | None: the logo and the links in the header |
| `/verify-email` | Confirm your email | None: the logo and the links in the header |
| `/join` | Join a shop | None: the logo and the links in the header |
| `/platform-admin/recover` | Platform admin recovery | None: the logo and the links in the header |
| `/unsubscribe` | Unsubscribe | None: the logo and the links in the header |
| `/pos/login` | Register log in | None: the logo and the links in the header |

### Help and legal pages

| Address | Page | Way back |
|---|---|---|
| `/help` | Help | None: the logo and the links in the header |
| `/help/:guide` | One guide | None: the logo and the links in the header |
| `/terms` | Terms of Service | None: the logo and the links in the header |
| `/privacy` | Privacy Policy | None: the logo and the links in the header |
| `/contact` | Contact | None: the logo and the links in the header |

### Dashboard

| Address | Page | Way back |
|---|---|---|
| `/admin` | Dashboard (opens Products) | None: opens Products at once |
| `/admin/dashboard` | Home | None: it is in the sidebar, where Home is too |
| `/admin/products` | Products | None: it is in the sidebar, where Home is too |
| `/admin/products/new` | Add a product | "Back to products" (/admin/products) |
| `/admin/products/:productId/edit` | Edit a product | "Back to products" (/admin/products) |
| `/admin/products/import` | Import products | "Back to products" (/admin/products) |
| `/admin/collections` | Collections | None: it is in the sidebar, where Home is too |
| `/admin/collections/new` | Add a collection | "Back to collections" (/admin/collections) |
| `/admin/collections/:collectionId` | Collection | "Back to collections" (/admin/collections) |
| `/admin/stock` | Stock | None: it is in the sidebar, where Home is too |
| `/admin/stock/history` | Stock history | "Back to stock" (/admin/stock) |
| `/admin/stock/locations` | Locations | "Back to stock" (/admin/stock) |
| `/admin/categories` | Categories | None: it is in the sidebar, where Home is too |
| `/admin/orders` | Orders | None: it is in the sidebar, where Home is too |
| `/admin/orders/drafts` | Drafts | "Back to orders" (/admin/orders) |
| `/admin/orders/drafts/new` | Create an order | "Back to orders" (/admin/orders) |
| `/admin/orders/drafts/:draftId` | Draft order | "Back to drafts" (/admin/orders/drafts) |
| `/admin/orders/packing-slips` | Packing slips | "Back to orders" (/admin/orders) |
| `/admin/orders/:orderId` | One order | "Back to orders" (/admin/orders) |
| `/admin/returns` | Returns | None: it is in the sidebar, where Home is too |
| `/admin/customers` | Customers | None: it is in the sidebar, where Home is too |
| `/admin/customers/:customerId` | One customer | "Back to customers" (/admin/customers) |
| `/admin/shipping` | Shipping | None: it is in the sidebar, where Home is too |
| `/admin/reports` | Reports | None: it is in the sidebar, where Home is too |
| `/admin/reports/money` | Money | None: it is in the sidebar, where Home is too |
| `/admin/trends` | Trends | None: it is in the sidebar, where Home is too |
| `/admin/marketing` | Marketing | None: it is in the sidebar, where Home is too |
| `/admin/marketing/emails` | Emails | None: it is in the sidebar, where Home is too |
| `/admin/marketing/emails/new` | Write email | "Back to emails" (/admin/marketing/emails) |
| `/admin/marketing/emails/:campaignId` | One email | "Back to emails" (/admin/marketing/emails) |
| `/admin/reviews` | Reviews | None: it is in the sidebar, where Home is too |
| `/admin/team` | Team | None: it is in the sidebar, where Home is too |
| `/admin/billing` | Plan and billing | None: it is in the sidebar, where Home is too |
| `/admin/billing/receipts/:id` | Receipt | "Back to plan and billing" (/admin/billing) |
| `/admin/payments` | Payments | None: it is in the sidebar, where Home is too |
| `/admin/voice-notes` | Voice notes | None: it is in the sidebar, where Home is too |
| `/admin/account` | Your account | None: it is in the sidebar, where Home is too |
| `/admin/settings` | Settings | None: it is in the sidebar, where Home is too |
| `/admin/settings/ways-to-pay` | Ways to pay | None: it is in the sidebar, where Home is too |
| `/admin/settings/policies` | Policies | None: it is in the sidebar, where Home is too |
| `/admin/settings/activity` | Activity | None: it is in the sidebar, where Home is too |
| `/admin/theme` | Theme Studio | None: it is in the sidebar, where Home is too |
| `/admin/pages` | Pages and menu | None: it is in the sidebar, where Home is too |
| `/admin/pages/new` | Write a page | "Back to pages" (/admin/pages) |
| `/admin/pages/:pageId` | One page | "Back to pages" (/admin/pages) |
| `/admin/upgrade` | Upgrade to Pro | "Back to plan and billing" (/admin/billing) |

### Platform (platform admin)

| Address | Page | Way back |
|---|---|---|
| `/admin/platform` | Platform | None: the home page for a platform admin |
| `/admin/platform/shops` | Shops | None: it is in the sidebar, where Home is too |
| `/admin/platform/shops/:id` | One shop, for support | "Back to shops" (/admin/platform/shops) |
| `/admin/platform/jobs` | Background jobs | None: it is in the sidebar, where Home is too |
| `/admin/platform/trends` | Market trends | None: it is in the sidebar, where Home is too |
| `/admin/platform/plan-requests` | Plan payments | None: it is in the sidebar, where Home is too |
| `/admin/platform/plan-requests/review` | Review a plan payment from a link | "Back to plan payments" (/admin/platform/plan-requests) |
| `/admin/platform/plan-requests/:id` | One plan payment | "Back to plan payments" (/admin/platform/plan-requests) |
| `/admin/platform/feedback` | Messages | None: it is in the sidebar, where Home is too |
| `/admin/platform/feedback/:id` | One message | "Back to messages" (/admin/platform/feedback) |
| `/admin/platform/security` | Security | None: it is in the sidebar, where Home is too |

### Register (point of sale)

| Address | Page | Way back |
|---|---|---|
| `/pos` | Register (picks the store) | None: opens the register, or the till login when signed out |
| `/pos/:storeId` | Register | None: the home page for a Cashier |
| `/pos/:storeId/history` | Sales history | None: the register's tabs are always on screen |
| `/pos/:storeId/summary` | Daily summary | None: the register's tabs are always on screen |

### A shop

| Address | Page | Way back |
|---|---|---|
| `/store/:storeId` | Shop home | None: the shop's home |
| `/store/:storeId/products` | All products, a category or search | None: the shop's name in the header is the shop's home |
| `/store/:storeId/collections/:collectionId` | A collection | None: the shop's name in the header is the shop's home |
| `/store/:storeId/pages/:slug` | A page the shop wrote | None: the shop's name in the header is the shop's home |
| `/store/:storeId/products/:productId` | Product | "Back to results" when it was opened from a search or a filtered list, with that list kept. None when opened from a link. |
| `/store/:storeId/account` | Your orders | None: the shop's name in the header is the shop's home |
| `/store/:storeId/account/login` | Shop sign-in | None: the shop's name in the header is the shop's home |
| `/store/:storeId/account/register` | Shop sign-up | None: the shop's name in the header is the shop's home |
| `/store/:storeId/account/orders/:orderId` | One order | "Back to your orders" (/store/:storeId/account) |
| `/store/:storeId/cart` | Cart | None: the shop's name in the header is the shop's home |
| `/store/:storeId/checkout` | Checkout | "Back to cart" (/store/:storeId/cart) |
| `/store/:storeId/checkout/success` | Card payment result | None: the shop's name in the header is the shop's home. The way on: "Continue shopping" |
| `/store/:storeId/checkout/placed` | Order placed | None: the shop's name in the header is the shop's home. The way on: "Keep shopping" |
| `/store/:storeId/policies` | Shop policies | None: the shop's name in the header is the shop's home |

### Not found pages

| Address | Page | Way back |
|---|---|---|
| `*` | Page not found | One button: the shop, the register, the person's home or the home page |
| `/admin/*` | Dashboard page not found | The person's own home |
| `/pos/:storeId/*` | Register page not found | One button: the shop, the register, the person's home or the home page |
| `/store/:storeId/*` | Shop page not found | One button: the shop, the register, the person's home or the home page |

## Fixed issue (not navigation): signed out after a refresh

A page could show the signed-out view because the next `/api/v1/auth/refresh` call returned 401. It was first noticed with the same account signed in twice, but that was not the cause. Every refresh rotated the token and deleted the old one at once, and the browser could be left holding the deleted one:

1. The page changed while the refresh answer was on its way: the server had rotated the token, but the new cookie was never stored. The browser specs change pages quickly, so they hit this.
2. Two tabs of one browser refreshed at the same moment with the same cookie: one of them lost.

Now a rotated token keeps working for 30 seconds, then never again, and a sign-out ends it at once (`auth.service.ts`, December 2026). `e2e/auth-refresh-race.e2e.mjs` tries both cases in a real browser, and `tests/integration/phase1.test.ts` checks the 30 seconds, the replay after them, two refreshes at once and the sign-out.
