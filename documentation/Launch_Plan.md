# ZYRO launch plan

Status: approved 31 December 2026. Order: phases 0 to 4, setup and verified email from phase 8, then phase 10. The remaining phases follow. Work happens on the `launch` branch.

## 1. Goal

ZYRO becomes a product that a real shop can run on every day: list products, take orders, get paid, ship, serve customers and see how the business is doing. Shopify is the reference for how complete and how calm it should feel. We follow its patterns, not its look, wording or brand.

**First market:** small shops in Pakistan. Cash on delivery, bank and wallet transfer, WhatsApp, couriers and rupees come first. Other countries keep working.

**Launch means** a merchant we have never met can sign up, set up a shop, sell, ship and get paid without our help.

## 2. Where we are today

I read the data model, the API contract, the main order, checkout, stock and payment code, and the readiness reports. I opened 26 screens as a visitor, owner and cashier, six of them on a phone size too.

### What is strong, and stays

| Area | Evidence |
|---|---|
| Quality base | 2,545 backend, 296 frontend and 20 Python tests pass. 5 storage tests are skipped because they need an emulator. Type checks pass. |
| Shop separation | Every query must name its shop, with a second check in the database |
| Money and stock | An order, its payment and its stock change are saved together or not at all |
| Local selling | Cash on delivery with a risk check, transfer receipts, courier cash matching |
| Register | Shifts, held sales, split payment, returns, receipts |
| AI | One controlled path with limits and costs, always reviewed by a person |

We build on this. No rewrite.

### What blocks a real launch

| # | Problem | Why it matters |
|---|---|---|
| 1 | Card payments for every shop go to one Stripe account, the platform's. Nothing passes the money to the merchant. | Merchants would not receive their money. Cards must stay off until this is fixed. |
| 2 | Shoppers get no order email. The only emails are password reset, cart reminder and plan payment. | A shopper pays and hears nothing |
| 3 | No product options such as size or colour | Clothing and shoe shops cannot use ZYRO |
| 4 | No Customers page | A shop cannot see who buys from it |
| 5 | An order has no page of its own, no notes, no history, one shipment only, and online orders can only be refunded in full | Daily order work does not fit real cases |
| 6 | A tax rate exists in the database, but there is no screen or API to set it | Registered shops cannot charge tax |
| 7 | The Business plan sells "Your own domain name". The name is saved but never works. | We would be charging for something that does not exist |
| 8 | The live API took 58 seconds to answer after sleeping. Free Redis loses carts on restart. Scheduled jobs stop while it sleeps. | Shoppers leave |
| 9 | On the live site, sign-in limits count Vercel's servers, not visitors | One person's failed sign-ins can affect others |
| 10 | Email addresses are never verified. Owners choose passwords for their staff. | Fake accounts and shared passwords |
| 11 | Known critical security warnings in Vite and cross-spawn | Must be cleared first |
| 12 | Terms and Privacy pages are marked as templates. Company and contact details are missing. | Legal risk |

### What is missing compared with a complete commerce product

- Products: draft and archived status, collections, bulk edit, CSV import and export, stock history, low-stock list, more than one location (the database supports it, the screens do not)
- Orders: draft orders, tags, partial shipping, partial refunds, online returns, packing slips, CSV export
- Shop: extra pages, menus, saved addresses, order tracking without an account
- Business: finance view, saved reports, activity log, owner-run data export and shop closing

### What is wrong with the screens

| Screen | Finding |
|---|---|
| Home page | About 1,780 words and 10,000 pixels tall. The cookie notice covers the main button. |
| Dashboard | About 1,300 words, 59 buttons, 10 separate panels. "Rs 582,920" runs out of its tile. Large empty space at the bottom. On a phone, other shops' trending products come before the owner's own sales. |
| Products | Two red and green links on every row, and a trends panel takes a third of the width |
| Add product | Squeezed into a narrow side column |
| Orders | Unpaid orders have no tab, though the list shows them. Shipping zones sit under the order list. On a phone the total and status are cut off. |
| Settings | One long page with four separate Save buttons. It says "Card payments are always on" even when they are off. |
| All admin pages | "Back to dashboard" repeats what the sidebar already does. Filters are lost when the page is refreshed. |

## 3. Product structure

### Merchant admin

| Section | Pages |
|---|---|
| Home | What needs doing today, then sales |
| Orders | All orders, Drafts, Returns, Abandoned carts |
| Products | All products, Collections, Stock |
| Customers | All customers, one customer |
| Marketing | Discounts, Emails, Reviews |
| Analytics | Overview, Sales, Products, Customers, Market trends |
| Finance | Overview, Cash on delivery, Transfers, Courier cash |
| Online store | Theme, Pages, Menus, Policies |
| Register | Open register, Shifts |
| Settings | Shop details, Payments, Shipping, Tax, Notifications, Team, Domain, Plan, Data |

The top bar keeps three things: search, notifications and the account menu. Voice notes become a microphone in search. Theme choice, feedback and "Browse shops" move into the account menu. Old links redirect to the new pages.

### Dashboards

| Dashboard | For | Question it answers | Main element |
|---|---|---|---|
| Home | Owner, manager | What do I need to do now? | To-do list: orders to ship, transfers to check, stock running out |
| Analytics | Owner, manager | How is the shop doing? | Sales over time, with reports behind it |
| Finance | Owner | Where is my money? | Money received, and money still owed by couriers and shoppers |
| Stock | Stock staff | What should I reorder? | Items running out, with days left |
| Customers | Owner | Who are my best buyers? | Customer list with total spent and last order |
| Register | Cashier, manager | How is today at the counter? | Today's sales and the open shift |
| Platform | ZYRO team | Is ZYRO healthy and growing? | Shops needing attention, sales, revenue, AI cost, failed jobs |

## 4. Design rules

Your rules and the matching `deslop-ui` skill become the project's standard. Each one gets a clear test.

| Rule | How we hold to it |
|---|---|
| Write less | No explanation under a heading or a field, except an error. Extra help goes in a tooltip. |
| One word per thing | One word list for the whole app. Example: always "Stock", never "Inventory". |
| Clear buttons | "Create discount", "Ship order", "Refund Rs 2,500". Never "Submit" or "OK". |
| One filled button per page | Checked automatically |
| Less decoration | No gradients, sparkle icons, or cards inside cards. Glow only behind the landing page. |
| Badges for exceptions | "Unpaid" and "Out of stock" get a badge. "Completed" and "Active" are plain text. |
| Clickable rows | The whole row opens the item, with an arrow that is always visible |
| Links that can be shared | Tabs, filters, search and page number live in the address |
| Long lists | Capped, with "Show more" |
| No nested dialogs, no movement on hover | Checked in review |
| Codes only in monospace | Order IDs, tracking numbers, SKUs |

**Look: black and lime, everywhere.** ZYRO is a brand, so the landing page, dashboard, register, shops, sign-in, emails and error pages all wear the same design:

- Colours: black pages, lime as the brand colour, cobalt only behind the landing page. Red, amber and green only when they mean something.
- Fonts: Instrument Serif for page titles and large figures, Plus Jakarta Sans for the rest. A page title ends in a lime dot; a question or a name someone typed does not.
- One solid lime block per view, for the thing that matters most there: sales on Home, the total at checkout and at the register (`.brand-block`).
- Buttons are pills. The current page in the main menu is a lime pill; a chosen tab or filter is a white pill.
- Charts: lime means online sales. Everything else is neutral.
- Light is offered in the dashboard and register only. Every public page is always black and lime, unless a shop chose its own theme.
- Emails: a lime heading, one black button (`backend/src/lib/emailLayout.ts`).

**Shared parts, built once:** page header, data table, filters, form with one save bar, side sheet, confirmation, empty state, loading state, money, date and status. Every list and form uses them.

**Layout:** option A of the three layouts, a sidebar with every section and a to-do list first on Home.

## 5. Main technical decisions

| Decision | Choice | Reason |
|---|---|---|
| Stack | Keep React, Express, PostgreSQL, MongoDB and Redis | It works and is well tested |
| Product options | Up to 3 options and 100 variants per product. Every existing product gets one default variant. | Stock, carts, orders and the register then follow one rule, and old data keeps working |
| Shipping | A new shipment record holding chosen items, replacing one shipment per order | Allows partial shipping |
| Refunds | Many refunds per payment, never more than was paid | Allows partial refunds online |
| Order history | Every change writes one line: who, what, when | Needed for support and trust |
| Emails | Saved in the same step as the order, then sent by the worker with retries | An email is never lost or sent twice |
| Card money | Each merchant connects their own payment account. ZYRO never holds shoppers' money. | Safest legally and simplest to run |
| Payment provider | One local provider first. Safepay is my first choice, once its sandbox is confirmed. The code already has a slot for it. | The project's own notes say Stripe does not onboard businesses in Pakistan |
| Merchant keys | Stored encrypted, never shown again | They can move money |
| Permissions | Add Stock, Marketing and Finance roles to Cashier and Manager | Staff see only their work |
| Lists | Paged by the server, tested with 5,000 products and 50,000 orders | Stays fast as shops grow |
| Database changes | Add first, copy data, switch, remove later. Each has a rollback. | No downtime and no lost orders |

## 6. Work, in order

Each phase ends with something you can open and try. Size compares the phases with each other.

### Phase 0: Safe start (small)

- Work on a `launch` branch. Tag today's version so it can always be restored.
- Clear the critical security warnings and move to Node 24
- Give tests their own databases and run them in parallel. Today they use the same database as your demo shop.
- Turn off what is not true yet: cards for shops, "Your own domain name", "Card payments are always on"
- Remove student project wording from the app and main documents

**Done when:** all tests pass and nothing in the app promises something that does not work.

### Phase 1: Design system and admin frame (medium)

- Three layout options, then your choice
- Shared parts from section 4, new sidebar, top bar and search
- Move Orders and Products to the new parts first, as the pattern for the rest

**Status:** built on the `launch` branch.

- New pages: Home (to-do list and sales), Reports, Trends, Shipping, one order, and add or edit a product. Each has its own address.
- Every other dashboard page uses the shared page header, buttons and tables.
- The landing page is rewritten and much shorter.
- Search across the whole shop moves to phase 2, when customers can be searched too.

**Done when:** both pages work fully at 390, 768, 1366 and 1920 pixels wide, by keyboard, in light and dark.

### Phase 2: Orders, customers and messages (large)

**Done, 2026-12-31.** Known gaps: a delivery charge that was already refunded can be offered for refund again, and Stripe forgets a repeated refund request after about a day.

- Order page with items, payment, shipping, customer, notes and history
- Unpaid tab, tags, bulk actions, CSV export, packing slip, draft orders
- Partial shipping, partial refunds and online returns
- Customers list and page: orders, total spent, addresses, notes, tags
- Emails for order placed, payment received, shipped, delivered, refunded and cancelled, plus "new order" for the merchant
- WhatsApp button that opens a ready message. Automatic WhatsApp comes later because it needs a Meta business account.
- Order tracking page that works without an account
- Search across orders, products and customers
- Fix three gaps found in phase 1: cancelling an unpaid order does not return its stock or close its payment; an unpaid bank-transfer order cannot be cancelled on screen; a cash on delivery order cannot be marked shipped before the cash is recorded

**Done when:** one order can be placed, part shipped, part refunded and tracked, and every step sends the right email once.

### Phase 3: Products and stock (large)

**Done, 2026-12-31.** 500 products in 3,000 sizes and colours import in under half a minute and sell online and at the register. Known gaps: the register sells only from the default location (phase 7), and collection pages are not in the sitemap (phase 6).

- Options and variants everywhere: product page, cart, checkout, orders, register, reports, CSV
- Full-page product editor with draft, active and archived
- Collections, chosen by hand or by rule
- Stock page with history, reasons, low-stock list and more than one location
- CSV import with a preview before anything is saved, export and bulk edit

**Done when:** a clothing shop with 500 products in sizes and colours can be imported and sold online and at the counter with correct stock.

### Phase 4: Checkout, payments and storefront (large)

**Done, 2026-12-31, except the merchant's own card payments**, which wait for a payment provider account (section 9). Shops sell with cash on delivery and bank transfer until then. Photos uploaded before this phase keep their one full size.

- One-page checkout with clear totals, saved addresses and Pakistani phone and city fields
- Shipping by city or area, free shipping above an amount, delivery time
- Tax settings, with prices including or excluding tax
- Merchant's own payment account, with refunds and daily matching of payments to orders
- Storefront cleaned to the new rules: faster pages, better product photos, variant picker, stock and delivery shown before checkout
- Links that show the shop's name instead of a long ID

**Done when:** a real sandbox payment reaches the merchant's account and matches the order. Without a provider account, this ships with cash on delivery and transfer only.

### Phase 5: Home, Analytics and Finance (medium)

**Done, 2026-12-31.** Reports take any dates, compare with the days before and export; Reports has a Money page (received, refunded and owed, by way to pay) that counts money on the day it moved; profit is after discounts and tax; the tip of the week is on Home with one action. Not there: card and courier fees, because no provider or courier account tells ZYRO what they charge.

- The dashboards in section 3
- Reports with any date range, comparison and CSV export
- Finance: money received, owed, refunded and fees. Profit where costs are known.
- AI tips move here as short suggestions with one action each

**Done when:** every figure matches the orders behind it, proved by tests.

### Phase 6: Marketing and Online store (medium)

- Automatic discounts, free shipping, buy one get one, per-customer limits, start and end dates (done 2026-12-31: one discount per order, the best automatic one unless a code takes off more, online and at the register)
- Email campaigns to customer groups, only to people who agreed, with unsubscribe (done 2027-01-01: 50, 500 or 1,000 emails a month by plan; each email shows the orders its readers placed in the week after)
- Pages and menus (done 2027-01-01: the owner writes pages and picks the links under the header; left alone, the menu is the categories)
- Simpler theme editing with ready-made themes (done 2027-01-01: the Theme page opens on ten looks; Homepage, Style and Assistant are the other tabs)
- SEO titles and product data for Google (done 2027-01-01: each product's price, stock and stars for search results, collections and pages at their own address and in the sitemap, and a product link for Google Merchant Center and Meta). Redirects came with phase 8: an old link, or the ZYRO address of a shop with its own domain, leads to the same page

### Phase 7: Register (medium)

**Done 2027-01-01.** Tested in `backend/tests/integration/pos-register.test.ts` and `frontend/e2e/pos-offline.e2e.mjs`: sales made offline survive a reload and each arrives once, also when only the answer to a sale was lost.

- Offline is for cash only. The register keeps up to 5,000 products, the tax settings and the automatic discounts on the device. Codes, customers, held sales, returns and closing the shift wait for the internet.
- An offline sale is recorded as it was charged. It is tagged `offline`, and `check price` when it was sold for less than today's price. A stock count that was too low is corrected, with a line in the stock history.
- The register's page is kept by a service worker that covers `/pos` only (`frontend/public/register-sw.js`).
- Barcodes: a scanner works anywhere on the page; the camera works in browsers that can read barcodes themselves (Chrome on Android). The barcode number goes in the SKU, and Google gets it as the GTIN.

- Variants, SKU search and barcode scanning
- Choose location, print to receipt printers, send receipts by email or WhatsApp
- Shift report for the manager
- Keeps selling for cash when the internet drops, then syncs

**Done when:** a cashier can sell for 30 minutes offline and every sale arrives once.

### Phase 8: Setup, settings, team and security (medium)

**Part 1 done, 2026-12-31:** setup guide, a shop that opens when it is ready, confirmed email, and an account page to change name, email and password. Shops that were already open stay open.

- Setup guide after sign-up: add a product, set shipping, choose payments, open the shop
- Settings in separate pages with one save bar (done 2026-12-31: Settings, Ways to pay, Policies)
- Verified email, staff invited by email (both done 2026-12-31), two-step login and the list of logged-in devices (done 2027-01-01, for everyone who runs a shop)
- Activity log for important changes (done 2027-01-01: Settings, Activity)
- Export shop data, delete the shop, answer customer data requests (done 2027-01-01). A shop is deleted 30 days after its owner asks, by a job that runs every six hours. Anyone can download their own data and delete their account.
- Shop's own domain with automatic HTTPS (done 2027-01-01: Settings, Web address; on Pro and Business, and shown on the price list only where `VERCEL_TOKEN` is set). The owner adds the DNS records they are shown; one of them proves the domain is theirs. Changing the shop's link at ZYRO is there too, and old links go on working.

### Phase 9: ZYRO's own side (medium)

**Done 2027-01-01.** The Platform page says what waits and which shops need help and why. One page per shop gives a plan, pauses a shop with a reason, and helps an owner who is locked out; the owner sees all of it in their own activity. Failed background jobs can be tried again, and plan payments have receipts. The help centre has 16 short guides, the Contact page sends questions and reports to one inbox, and the home page is under 450 words, checked by `frontend/e2e/landing.e2e.mjs`.

- Platform dashboard: growth, revenue, AI cost, failed jobs, shops needing help
- Shop page for support, with plan, limits, pause and activity. Any support access is logged.
- Plan payments, invoices, renewals and reminders
- New home page: under 450 words, one message, real product screenshots, no invented numbers
- Help centre with short guides

### Phase 10: Launch (medium)

**Software part done, 2026-12-31:** no security warning left in the packages that run in production, browser errors reported, password checks moved off the main thread after the load test, database restore practised. What is left needs accounts, payments or people: `Go_Live.md`.

- Always-on hosting, managed Redis, permanent file storage, own domain and staging copy
- Correct visitor limits behind the proxy
- Clear the backend's remaining security warnings (5 high, 8 moderate, none critical). They need major version upgrades: zod 4 and Prisma 7 first.
- Error tracking, uptime checks, alerts and a status page
- Daily backups, and one full restore proved to work
- Load test, security review and accessibility check
- Private beta with 5 to 10 real shops, fix what they find, then open sign-up

**Done when:** the checklist in section 8 is complete.

### After launch

Urdu screens, automatic WhatsApp, courier booking and labels, gift cards, loyalty, subscriptions, public API and apps, mobile app, more payment providers. Useful, but not needed for the first real shops.

**Shortest safe path:** if you want real shops sooner, phases 0 to 4, setup and verified email from phase 8, and phase 10 are enough for a private beta.

## 7. How I will work

- Small commits by `Syedo-maker`, with no Claude line. Nothing is pushed until you say so.
- `main` deploys to the live site, so only finished and approved phases go there
- The phases run one after another without a stop for approval (owner's decision, 31 December 2026). Each phase ends with its tests passing and a list of what is not done.
- A feature must help a merchant or shopper do a real task. Otherwise it goes on a later list.
- Every new screen has loading, empty and error states and works on a phone
- Every money or stock change gets tests, including two people acting at once

## 8. Ready to launch checklist

| Area | Target |
|---|---|
| Full journeys | Sign up to first sale, order to refund, register shift, and staff invite all pass in a real browser |
| Speed | Main content on a shop page within 2.5 seconds on a mid-range phone. API answers 95% of reads within 300 ms. |
| Reliability | No sleeping server. Alerts reach a person within 5 minutes. |
| Data | Restore tested. No order, payment or stock mismatch in the beta. |
| Security | No critical or high warning left open. Shop separation tested on every new endpoint. |
| Accessibility | WCAG 2.2 AA on every main journey |
| Legal | Terms and Privacy reviewed by a lawyer. Company details published. |
| Honesty | No feature, number or claim shown that is not real |

## 9. What only you can provide

| Item | Needed by |
|---|---|
| Payment provider business account and sandbox keys | Phase 4 |
| Domain name | Phase 8 |
| Email sending domain, with access to its DNS | Phase 2, for real sending |
| Paid hosting | Phase 10 |
| Company name, address, contact email, lawyer review | Phase 10 |
| 5 to 10 shops for the beta | Phase 10 |

I can build and test everything else without waiting for these.

## 10. Risks

| Risk | What we do |
|---|---|
| Variants touch stock, carts, orders and the register | Its own phase, old data converted with a check that totals match before and after |
| Payment approval takes long | Launch with cash on delivery and transfer. The provider plugs in later. |
| Redesign breaks working features | Move one section at a time and keep the tests passing |
| Too many features again | The section 7 rule and your review after each phase |
| Live demo breaks | Separate branch, tagged version, staging copy |

## 11. Decisions used

These apply until the owner says otherwise.

1. **Is the live demo still needed for a university review?** My choice: yes, so `main` stays untouched until you say otherwise.
2. **Full plan or shortest path first?** My choice: shortest path to a private beta, then the remaining phases.
3. **The README names Muhammad Ibrahim and Syed Sikander Gillani as the authors.** My choice: remove the university wording and keep their credit.
