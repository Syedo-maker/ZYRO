# Shop directory, plan buttons and navigation (2026-12)

Three fixes to problems found on the live site, and the rules they follow. The pull requests are
#104 (slow or sleeping server), #105 (plan buttons), #106 (shop directory) and #107 (navigation).
Follow-ups: #110 and #111 (two browser tests made independent of timing), #112 (the empty /shop and a
stronger layout check) and #113 (landing page payment wording).

## The shop directory (/shop)

### Which shops are listed

A shop is listed when all of these are true:

1. Its owner has left "Show my shop in the directory" on (`listedInDirectory`, on by default).
2. It has at least **1 product**. A shop with no product stays hidden. A shop with fewer than 3
   products is listed with a **"New store"** badge. (Owner's decision, 2026-12-15. Before that a shop
   needed 3 products.)
3. It is not a demo store (its address does not start with `demo-scout-`).

The one exception is the **showcase demo store**, `demo-scout-video-showcase`. It is always listed
last, after every real shop, with a "Demo store" badge and the line "A sample shop for trying ZYRO."
The setting `DIRECTORY_SHOWCASE_DEMO_SLUG` chooses it:
- not set: the showcase store above;
- `off` (or empty): no demo store at all;
- another `demo-scout-` address: that store instead.

An address that is not a demo address is ignored, so a real shop can never be given the badge.

The rule lives in `backend/src/modules/stores/directory.service.ts`. `MIN_PRODUCTS` (1) and `NEW_STORE_BELOW` (3) are
the two numbers. The directory answer has a `newStore` field, and the owner's Settings page says
"Add at least 1 product to appear in the shop list." until the shop has one. The directory answer has a `demo`
field (true or false) so the page knows which shop gets the badge. The landing page's preview of
shops leaves the demo store out.

### What the page shows

| State | What the visitor sees |
|---|---|
| Loading | "Loading shops" |
| The server did not answer | The reason, and a "Try again" button. Never an empty list. |
| No shop listed yet | "No stores are listed yet", "A shop appears here once its owner has added at least 1 product.", and a link to open a store (not shown to someone who already has a store, the same rule as the header) |
| A search found nothing | "No shops matched" and "Try a different name or category." |

Only public details are shown: name, logo, description, category, product count. Nothing private
about a shop or its owner is part of the directory answer.

### Why the live directory was empty (2026-12-08)

Of the 12 real shops, none had 3 products: two had 1 product, ten had none. The 7 demo stores are
never listed in production. After #106 the showcase demo store appears, with its badge, until real
shops qualify.

## Plan buttons (Plan and billing)

Every plan and AI pack button either works or is disabled with a short reason **right under it**.
The reason is linked to the button (`aria-describedby`), so a screen reader reads it too. The rule
is in `frontend/src/lib/planButtons.ts`.

| Situation | Pro and Business | AI packs |
|---|---|---|
| No payments set up | Disabled: "Pro upgrade will be available soon. Payments are not set up yet." | Disabled: "AI packs will be available soon. Payments are not set up yet." |
| Pro by bank or wallet transfer only | Pro: "Upgrade to Pro" (the transfer page). Business: disabled with its reason. | Disabled with the reason |
| Card payments (Stripe) | "Choose Pro" and "Choose Business" open Stripe's page | "Buy for ..." |
| Already on a paid card plan | "To change plan, cancel in Manage subscription, then choose the new plan when the current one ends." | As above |

The server says which ways to pay exist (`/plans` answers `billingConfigured` and
`transferConfigured`). The buttons therefore switch on by themselves once payments are set up: no
code change is needed.

Managers and Cashiers see "Only the store owner can change the plan or buy AI packs." The upgrade
page says "Only the store owner can change the plan."

The landing page's prices follow the same answer:
- It mentions Stripe only when card payments are really set up. Today it says paid plans are not on
  sale yet.
- A signed-in owner's plan buttons there go to their own plans, not to sign-up.

The rest of the landing page talks about card payments in a way that is true either way: cards are
mentioned as available "once card payments are switched on" (the trust section, "How it works" and
the FAQ, #113). The old present-tense phrases ("Card payments go through Stripe", "Take card
payments", "alongside card payments") are on the banned list in `frontend/e2e/banned-public-terms.mjs`,
so the built-site scan in CI and the public-content test fail if they come back. The Terms and
Privacy pages still name Stripe as the card processor; changing legal text is the owner's call.

## Navigation

### Home for each person

The ZYRO logo, "Go to dashboard" on the landing page and the button on an error page all go to the
same place (`frontend/src/lib/navigation.ts`):

| Who | Home |
|---|---|
| Signed out | The landing page |
| Store owner | The dashboard |
| Manager | The dashboard |
| Cashier | The register (`/pos/<store>`) |
| Platform admin with no store | Platform |
| Shopper (no store) | The shop directory |

### The account menu

In the dashboard header, on /shop, and on the owner's own storefront, the name (only the initial on
a phone) opens a menu:
- Dashboard (or Register for a Cashier);
- View the store as shoppers see it;
- Settings (owner only);
- Platform (platform admin);
- Switch store (other stores this person works at);
- Sign out.

It is a normal button with links inside, so it works from the keyboard. Escape closes it and puts
the focus back on the button.

### Back to dashboard

The owner or staff of a store see a thin bar on that store's pages, cart and checkout: "You are
viewing your store as shoppers see it." with "Back to dashboard" ("Back to the register" for a
Cashier). Visitors, shoppers and the owners of other stores never see it. It is hidden inside the
Theme Studio preview.

"View storefront" and "Open register" open in the same tab, so the browser's back button returns
to the dashboard. The register's header also has "Back to dashboard" for an owner or a Manager. A
Cashier does not see it, because the register is their home.

### After logging in

Everyone starts at the same home as the ZYRO logo (see the table above): owner and Manager at the
dashboard, a Cashier at the register of their store, a shopper at /shop. Staff who only look after
products start at Products. A link that sent the person to the login page still wins. (Until
2026-12-15 owners and Managers landed on Products after logging in.) A brand-new store still opens on
Products right after sign-up, so the owner can add their first product.

### Signed in already

- `/login` sends a signed-in person to their home.
- `/register` does the same for anyone with a store or platform access. A signed-in shopper can
  still open a store there.

### Tenant isolation

None of this gives anyone access to anything. Every dashboard request is still checked on the
server, per store and per permission. On top of that, the screens only ever offer the signed-in
person's own stores (from `/users/me/stores`):
- the bar and the menu check the store being viewed against that list;
- the store switcher lists only those stores;
- a store id saved in the browser that is not one of them is ignored.

Tests cover the owner of one store visiting another, a planted store id, and the switcher.

### A slow or sleeping server

The free API server sleeps when idle and can take up to a minute to wake. If a request takes more
than 4 seconds, a small notice says "Waking up the server, this can take up to a minute the first
time." Reads are retried once. A dead network or a server error shows a message with "Try again".
The dashboard, register and account pages never go blank, and a failed check never signs anyone
out.

### Pages load inside the layout

Each layout (dashboard, storefront, register) has its own loading boundary around the page area. The
header, menu and sidebar stay in place while a page's code loads.

One thing to know: when a link leads to a different layout (for example the ZYRO logo on /shop leads
to the dashboard), the address changes first and the old page stays on screen until the new layout's
code has loaded. A click in that short moment lands on the old page. Tests therefore wait for the new
layout before using it.

## Tests

| Area | Unit tests | Browser test |
|---|---|---|
| Directory | `backend/tests/unit/demo-showcase.test.ts`, `tests/integration/directory-showcase.test.ts` | `frontend/e2e/shop-directory.e2e.mjs` |
| Plan buttons | `frontend/tests/planButtons.test.ts` | `frontend/e2e/plan-buttons.e2e.mjs` |
| Navigation | `frontend/tests/navigation.test.ts` | `frontend/e2e/navigation.e2e.mjs` |
| Slow server | `frontend/tests/requestErrors.test.ts` | `frontend/e2e/slow-api.e2e.mjs` |

All four browser tests run in CI, at 1280 px and 390 px wide. Each test was shown to catch a
regression: the app was broken on purpose, the test failed, and the code was restored.

Two checks failed now and then for timing reasons, not because the app was wrong, and were fixed
without loosening them:
- Navigation (#110, #112): the account menu was clicked while /shop was still on screen (see "Pages
  load inside the layout"). The test now waits for the dashboard layout. A separate check holds the
  dashboard page's code back on purpose: the header and the menu must show while it waits, and the
  menu must stay open once the page arrives. Removing the per-layout loading boundary fails it.
- Slow server (#111): the window in which store reads are dropped now starts at the first read, not
  before the page loads, so the automatic retry is always what loads the store. Switching the retry
  off fails it.

After these, the 11 browser tests in CI passed three full runs in a row locally (578 checks a run).

### Terms, Privacy and the FAQ (2026-12-14)

The Terms said paid plans "are billed monthly in advance through Stripe", the Privacy page listed Stripe
for "card payments for orders and plans", and the FAQ said card details "are handled by Stripe". Card
billing is off on the hosted site, so these now say that paid plans are not available to buy online yet,
and that the accepted payment methods and the price in the shopper's currency will be shown before
anyone pays. The pages stay marked as templates. The old phrases are on the banned list, so the
built-site scan and the public-content test fail if they come back. The wording changes again once Pro
plan payments are built.

### Small follow-ups

- The register opens in the same tab and has "Back to dashboard" (owner and Manager).
- A Cashier lands on the register after logging in.
- /shop and /contact have a "Send feedback" button.
- On a phone, the storefront's shop name and category links are at least 44 px tall.
- The older browser tests (error pages, phase 1) take the web and API addresses from the
  environment, like the newer ones.

The navigation and feedback browser tests check each of these. Undoing the four app changes made
them fail (9 failed checks), and they passed again once the code was restored.
