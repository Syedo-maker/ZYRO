# Phase Gates: A Phased Checklist With a Mandatory Test Before Every Next Phase

Written 2026-09-26. **The rule: no phase begins until the previous phase has been fully tested and approved.** A phase is finished only when its gate is passed and you have signed it off. "Almost passing" is not passing.

This replaces the earlier idea of leaving most testing to a final Phase 7. Testing now happens at the end of every phase. Phase 7 keeps only the work that needs the whole system built (see the end).

## How a gate works

1. Build the phase.
2. Run the **gate**: the common checks below, plus the phase's own tests.
3. If anything fails, fix it and **run the whole gate again**. A partial pass does not count.
4. Show the results and do a short walkthrough. You approve, or send it back.
5. Only then does the next phase start. Approval is recorded in the phase's sign-off line.

### The common gate (every phase, no exceptions)

| # | Check | How it is checked |
|---|---|---|
| G1 | **It builds** | Backend `npx tsc --noEmit`, frontend `npx tsc -b` and `npm run build`, and `npx prisma migrate deploy` on an empty database, all with no errors |
| G2 | **Nothing older broke** | Every earlier phase's tests are run again and all pass |
| G3 | **The phase's own tests pass** | The list under each phase below |
| G4 | **Tenant isolation** | For every new table or endpoint: a test that store B cannot read, change or even detect store A's data (a 404 or 403, never the data) |
| G5 | **Permissions and input** | For every new endpoint: no token gives 401, the wrong role gives 403, bad input gives 400, and the right person can do it |
| G6 | **A human walkthrough** | Someone clicks through the phase's screens in a real browser, at desktop width and at 375 px phone width, with no console errors |
| G7 | **Documents match the code** | The phase document exists, the plan checklist is ticked, `openapi.yaml` lints with no errors, `.env.example` lists any new setting, `SCOPE_UPDATES.md` is updated, no em dash anywhere |
| G8 | **No secrets, no leftovers** | Nothing secret in the commit, no throwaway test data left in the database, no temporary files committed |
| G9 | **Sign-off** | The approval line at the end of the phase is filled in |

Extra rules for AI phases: no customer personal data in any prompt; AI output is never trusted for a price, amount or plan; a failed AI call costs no quota; the feature still works (or fails politely) with no AI key.

Extra rules for payment phases: an amount or plan changes only from a verified webhook; the same event delivered twice changes nothing more; a wrong amount is refused.

**Test commands** (see `backend/tests/README.md`):
- backend = `npm test` in `backend/` (Jest and Supertest against the real Postgres, MongoDB and Redis; `npm test -- <name>` runs one suite, for example `npm test -- billing`);
- real services = `npm run test:real` in `backend/` (the real Anthropic API and Stripe test mode; needs the keys in `backend/.env`);
- browser = `WEB=<web app address> API_ROOT=<e2e API address> node e2e/<suite>.e2e.mjs` in `frontend/` (needs `npx tsx scripts/e2e-server.ts` in `backend/` and `npm run dev` in `frontend/`; a spec has no default address and stops if one is missing);
- python = `.\.venv\Scripts\python.exe -m pytest` in `recommendation-service/`.
A suite name like `phase1` below means `backend/tests/integration/phase1.test.ts`.

---

## Where things stand (written 2026-09-26, updated 2026-09-29)

Phases 0 to 6 and Part A are built and their tests pass. On 2026-09-26 the gaps first listed here were closed, on your instruction that there be none:

| Gap | Now |
|---|---|
| Backend tests were scripts, not Jest | All 16 suites moved to Jest and Supertest (every check kept, one Jest test each); 36 more unit tests; 1,002 backend tests in all |
| Part A's tests were throwaway | Committed: `billing` (50) and `partA-billing` in the browser (17) |
| No phone or tablet walkthrough | `responsive` browser suite: every storefront, admin and register screen at 375 px and 768 px. It found and fixed real faults (Products and Marketing pages scrolled sideways on a phone) |
| No screen to endpoint table | `documentation/Phase0_Traceability.md`, checked by `contract` and `contract-routes`. They found a promised endpoint the server never had (removed from the contract) and a wireframe card never built (cart-recovery performance, now built, with sales by category) |
| Migrations on an empty database, tenant scoping of every table | Now automated: `migrations`, `tenant-scope` |
| Real Stripe never run | **Passed 2026-09-29** with a new, claimed test-mode key: `stripe-billing` (5), and in the browser `stripe-real` (22) and `stripe-discount` (15) |
| Real Anthropic API never run | **Passed 2026-09-29**: `anthropic` (3); a live run also wrote a product description, marketing copy and a growth tip |

**Update 2026-09-29: every gap is closed, and Phases 0 to 6 and Parts A, B and C are signed off.** Full gate at sign-off: 1,109 backend tests, 14 pytest, 12 browser suites with the test server, and all real-service suites above. Work merged since Part C and covered by that gate: AI text tidied (no em dashes, prices in the store's currency, PR #6), the store currency choice and Settings page (PR #7), and a Stripe browser-test fix (PR #8).

---

## Phase 0: Analysis and design

**Build:** database schema (Prisma and Mongoose), wireframes for every screen, the API contract.

**Tests that must pass**
- `prisma validate` passes, and `prisma migrate deploy` on an empty database creates every table.
- `openapi.yaml` lints with 0 errors.
- Every wireframe screen maps to at least one endpoint in the contract (a written traceability table).
- Every table with a store's data has a `tenantId` and is in the tenant-scoped list.

**Done when:** all four pass, and the schema was reviewed against the multi-tenancy rule.

**Tests:** `migrations` (a fresh schema gets every table), `tenant-scope` (every table with a `tenantId` is scoped), `contract` and `contract-routes` (the table, the contract and the server agree), `openapi.yaml` lint 0 errors.
**Status today:** all pass. No gaps.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 1: Foundation (authentication, multi-tenancy, catalog)

**Build:** register and log in, refresh and log out, store and staff, permissions, product create and edit, image upload, admin UI.

**Tests that must pass**
- `phase1` (80 checks), `security` (34 checks), browser `phase1-auth-catalog` (24 checks), and the phase's screens in `responsive`.
- Specifically: wrong password refused; expired and revoked tokens refused; login and registration rate limits; a staff member without a permission gets 403; store B cannot read or edit store A's products (404); only JPEG, PNG or WebP under 5 MB accepted; no password or token ever returned.

**Done when:** all pass, and a person can register, add a product with a picture and see it, with no console errors.

**Status today:** all pass. No gaps.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 2: Commerce core, cart and checkout, orders and shipping

**Build:** inventory in Postgres, customers, cart (Redis), Stripe checkout, orders, shipping zones, cancellations and refunds, storefront and admin orders UI.

**Tests that must pass**
- `commerce-core` (21), `checkout` (62), `orders` (63), `customers` (30), browser `phase2-checkout` (49), and the storefront screens in `responsive`.
- Specifically: two shoppers cannot buy the last unit; the same webhook twice makes one order; a wrong charged amount is refused; an out-of-stock payment is refunded automatically; a refund returns stock and money; the cart never shows a stale price.

**Done when:** all pass, and a shopper can buy, the merchant can ship and refund.

**Status today:** all pass with Stripe faked. **Blocked:** the real-Stripe runs (browser `stripe-real`, 22 checks, and `npm run test:real -- stripe-billing`) need a new Stripe test key; the old sandbox expired on 2026-09-26.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 2.5: Point of sale

**Build:** register screen, barcode and search, split cash and card payments, shifts and cash drawer, held sales, receipts, returns, daily summary, team page.

**Tests that must pass**
- `pos` (119 tests covering 120 checks), browser `phase2_5-pos` (70), and the register screens in `responsive` at phone and tablet width.
- Specifically: a cashier cannot exceed the discount limit; change is exact; a return puts stock back and takes cash from the drawer; a cashier with no register permission is turned away; POS and online sales share one inventory.

**Done when:** all pass, and a shift can be opened, sales made, and the shift closed with a correct drawer count.

**Status today:** all pass. No gaps.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 3: Commerce completeness (discounts, search, reviews, analytics, staff, storefront)

**Build:** discount codes, search and reviews, analytics dashboard, staff accounts, customer accounts, storefront and admin dashboard.

**Tests that must pass**
- `discounts` (108), `search-reviews` (86), `analytics` (49), `customers` (30), browser `phase3-storefront-admin` (93).
- Specifically: a code with a usage limit cannot be over-used by simultaneous checkouts; a verified-purchase review needs a real order; analytics equals hand-computed figures; refunds count in the period they are paid.

**Done when:** all pass, and the dashboard figures match the orders.

**Status today:** all pass. No gaps. (The Marketing page now also shows cart-recovery performance and sales by category, as its wireframe does.)
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 4: AI orchestrator and content tools

**Build:** orchestrator (queue, quota), descriptions, review summary, tags, SEO text, marketing copy, quota meter.

**Tests that must pass**
- `ai` (16), `ai-content` (52), unit `aiModels` (12), browser `phase4-ai-content` (27).
- Specifically: quota is reserved atomically (no two calls slip past the limit); a failed call gives the quota back; an unparsable AI reply is a clean error; a suggestion is never saved without the merchant; with no key the feature answers 503, not a crash.

**Done when:** all pass.

**Status today:** all pass with a fake AI. **Blocked:** the real Anthropic API has never been called; `npm run test:real -- anthropic` is written and waits for a key.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 5: Assistant, cart recovery, insights

**Build:** shopping assistant, abandoned-cart recovery, business insights, chat widget.

**Tests that must pass**
- `assistant` (20), `cart-recovery` (17), `insights` (16), browser `phase5-assistant` (10).
- Specifically: the assistant never suggests another store's product; chat has its own quota; a recovery email is sent once per cooldown; insights never show a number the database did not produce.

**Done when:** all pass.

**Status today:** all pass with a fake AI and fake email. **Blocked:** real AI (same key as Phase 4). Real email needs a SendGrid key; until then the recovery job logs what it would have sent, as designed.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Phase 6: Recommendation service (Python)

**Build:** FastAPI service, embeddings, similar-product endpoint, assistant upgrade, storefront rows.

**Tests that must pass**
- python `pytest` (14), `recommendations` (31), browser `phase6-recommendations` (14).
- Specifically: recommendations never include the product itself, sold-out products or another store's products; the service down means an empty list, not an error; a wrong token is refused.

**Done when:** all pass, and the real model has been tried once by hand.

**Status today:** passing; the real model was tried. **Open item:** AI product photo editing (stretch) is not built.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

## Part A: Revenue model (plans, billing, AI top-ups, cost controls, platform view)

**Build:** Free, Pro, Business; billing through Stripe; limits; top-up packs; cost controls; platform view.

**Tests that must pass**
- The whole earlier regression, plus these new checks (they exist as throwaway scripts today and must become committed tests): plan limits refuse with an upgrade hint; the price sent to Stripe is the server's; a wrong amount changes nothing; the same event twice credits once; an old subscription's late event is ignored; a lapsed plan falls to Free with no webhook; credits are spent after the allowance and returned on failure; an ordinary owner gets 403 on the platform routes and the platform view shows no emails.

**Done when:** all pass, **and** billing has run once against a real Stripe sandbox.

**Status today:** all pass; committed as `billing` (50), unit `plans` (14) and browser `partA-billing` (17). **Blocked:** real Stripe and real AI, as above.
**Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

---

## Parts still to build (each has its gate written now, before it starts)

*From Part B on, every part's tests are written in Jest and Supertest as it is built, and committed with it.*

### Part B: Usage counters
- **Build:** order and sales counters updated when an order completes; AI usage per store per month; the platform view reads them.
- **Tests:** an order (online or POS) increments exactly once; a refund is handled as decided; two simultaneous orders count as two; a cancelled or unpaid order does not count; counters equal a fresh recount from the orders table; store B's counters never change from store A's sales.
- **Done when:** counters match a full recount on a database with mixed orders, and the platform view matches.
- **Status (2026-09-28):** built; `usage-counters` (16) passes, with the full gate below. The refund decision: refunds and returns are counted separately (`refundCount`, `refundTotal`) in the month they are paid back, and net sales is gross minus refunds, the same as analytics. See `PartB_Usage_Counters.md`.
- **Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

### Part C: AI Growth Advisor
- **Build:** weekly job with cheap rules, then one AI message only when a rule fires; dashboard card; merchants can turn it off.
- **Tests:** each rule fires on hand-made data and not on data that misses it; no AI call when no rule fires; the message is built from totals only (a test that no order, customer or product text is in the prompt); at most one per store per week; off means none; a store's tip never uses another store's numbers; the platform pays (its quota is not used).
- **Done when:** a week of fake time produces the expected messages, and the AI is never handed personal data.
- **Status (2026-09-29):** built; `advisor-rules` (15), `advisor` (15) and browser `partC-advisor` (12) pass, with the full gate. Weeks are simulated by passing later dates. "Viewed but not bought" is not built: there is no product-view data. See `PartC_Growth_Advisor.md`.
- **Sign-off:** approved by Muhammad Ibrahim on 2026-09-29

### Part D: AI Trend Scout
- **Build:** weekly per-category reports from platform data and a trends source, shown as a dashboard card.
- **Tests:** platform data is anonymised (no single store can be identified, and a category with too few stores is suppressed); every claim in a report carries a source and a date; the prompt forbids inventing trends and a test feeds it empty data and gets "no data", not invented trends; one report per category per week is shared; the data source can be swapped without touching the rest.
- **Done when:** a report can be traced line by line to its input data.
- **Status (2026-09-30):** built; `trends` unit (34), `trends` end to end (23) and browser `partD-trends` (15) pass, with the full gate. Anonymised means: at least 5 stores in both the week and the 4 weeks before, no store over 60% of a figure, the same per keyword, and a store-count band instead of the exact number. Google Trends is imported from its CSV download (no self-serve API exists; scraping is ruled out). Each report stores its numbered facts and, per line, the ids it cites. See `PartD_Trend_Scout.md`.
- **Sign-off:** approved by Muhammad Ibrahim on 2026-09-30

### Part E: AI Payment and Trust
- **Build:** Cash on Delivery, payment adapter for local gateways, manual transfer with a screenshot, COD risk score, screenshot verifier, courier reconciliation, payment nudge, payment error helper.
- **Tests:** COD orders follow the same stock and order rules; the risk score is explainable and uses only the allowed inputs; only a risk level (never a store or an order) is shared across stores; the AI flags but never approves, refunds or changes an amount; a reused transaction id is caught; a wrong amount in a screenshot is flagged; a reconciliation run matches hand-made courier files exactly; a card number never reaches our server or an AI prompt; each gateway adapter passes the same contract test.
- **Done when:** the money paths are tested end to end with the real provider's test mode, not only fakes.
- **Status (2026-10-01):** built; `payments` unit (75), `gateways` unit (15), `payments` end to end (47) and browser `partE-payments` (19) pass, with the full gate. Every test in the gate's list is written and passing. On the "done when": cash on delivery and manual transfer have **no external provider at all**, so their money paths are tested end to end against the real database instead, and the one real provider ZYRO does use, Stripe, is still covered by `stripe-billing`, `stripe-real` and `stripe-discount` in its real test mode. The local gateway (JazzCash, Easypaisa) ships as a seam with one shared contract test and a signed test provider; a real adapter needs a merchant account to get the field names, hash formula and sandbox URLs, which is noted as an open dependency rather than guessed. "Payment nudge" was built as the consequence of the risk score (cash on delivery withheld, or a deposit asked for) rather than as a separate feature. See `PartE_Payment_And_Trust.md`.
- **Sign-off:** approved by Muhammad Ibrahim on 2026-10-01

### Part F: Search
- **Build:** keep keyword search independent of AI; optional semantic search.
- **Tests:** keyword search works with no AI key and no quota; results never cross stores; semantic search (if built) returns nothing outside the store and degrades to keyword search when the service is down.
- **Status (2026-10-03):** built; `search` unit (38), `search` end to end (28) and browser `partF-search` pass, and the 86 existing `search-reviews` checks still pass. Every test the gate asks for is written: the end-to-end suite's AI provider throws on every call, a test asserts the store's AI counters are unchanged by searching, and semantic search is proved to discard out-of-store ids and to fall back silently when the service is down. Beyond the gate: typo correction against each store's own vocabulary, a Roman Urdu dictionary, and an `exact=1` escape hatch so a shopper is never silently second-guessed. `find-skill` installed nothing: the MongoDB skill targets Atlas Search, which this self-hosted deployment refuses, and tells future sessions never to use `$text`, which is all this deployment has. See `PartF_Search.md`.
- **Sign-off:** approved by ______ on ______

### Part G (stretch): voice-note manager, bargaining assistant, festival planner
- **Tests (if built):** the bargaining assistant can never quote below the merchant's minimum, whatever the customer types (prompt-injection attempts included) and the final price is created on the server; a voice note only ever makes a draft the merchant must confirm.
- **Status (2026-10-03):** built; `bargain` unit (25), `voice` unit (25), `bargain-voice` end to end (29), 6 new Python tests and browser `partG-voice-bargain` pass, with the full gate. Both tests the gate names are written and passing. The floor is not protected by instructing the model: the model is never given the floor and has **no way to write a number at all**, only one word from six, and the server computes and clamps every price. Six prompt-injection attempts are tested, including a fake `</system>` block and a claim of store ownership. Voice notes needed a speech-to-text provider because Anthropic's API accepts no audio; faster-whisper runs locally in the Python service, off by default. The season and festival planner was **not built**: Part C's Growth Advisor already delivers it, which is recorded rather than quietly skipped. See `PartG_Voice_And_Bargaining.md`.
- **Status (2026-10-22):** bargaining removed by the supervisor's product-listing change (see `Product_Catalogue.md`). The voice-note tests continue as `voice.test.ts` and `partG-voice.e2e.mjs`.
- **Sign-off:** approved by ______ on ______

Each of B to G also has to pass G1 to G9.

---

## Issues 1 and 2: AI product suggestions, and separate shopper and owner experiences

Requested together on 2026-10-05, before Phase 7, as fixes rather than new parts.

### Issue 2: a shopper and an owner see different products
- **Tests:** a shopper is refused by the **server** on every owner endpoint, not merely shown a different menu; saying they prefer the owner experience grants them nothing; the public directory respects the owner's opt-out, leaves out shops with no real catalogue, and returns public fields only.
- **Status (2026-10-05):** built. `/` asks once and remembers; `/shop` is a public directory; a signed-in shopper is bounced out of the admin shell; the admin shell and the storefront each have one marked way across. Roles stay out of the JWT and are derived per request and per shop, as decided, because one person can own one shop and be a customer of another. Covered by `roles-and-ideas` (integration, 44 checks) and the `roles-and-ideas` browser suite (33 checks). The "enforce it server-side through middleware" requirement is proved across the **whole** API rather than a sample: `role-enforcement` (integration, 108 tests) calls every endpoint the contract declares with no credentials at all and requires each one to turn the caller away. It found no holes, and one documentation defect, now fixed: six of Part E's shopper-facing endpoints were listed as needing a token when they deliberately do not. See `Roles_And_AI_Product_Ideas.md`.
- **Sign-off:** approved by ______ on ______

### Issue 1: AI product suggestions from real trending keywords
- **Tests:** one press of "Suggest" is one AI call and **one** generation off the quota, not one per suggestion; a keyword the model claims but did not write is not shown to the merchant; the search log keeps nothing that identifies a person; a category with no data still gets suggestions and says so.
- **Status (2026-10-05):** built. Keywords come from three real providers behind a replaceable adapter (cross-shop best-seller keywords, the Google Trends files Part D imported, and a new privacy-safe search count reported only once five different shops have seen a word), cached daily. The attribution shown to the merchant is verified server-side rather than trusted. Nothing is saved until the merchant saves the product. Covered by `ideas` (unit, 18), `search-terms` (unit, 18), `roles-and-ideas` (integration) and the browser suite. See `Roles_And_AI_Product_Ideas.md`.
- **Sign-off:** approved by ______ on ______

Both also passed G1 to G9.

---

## Landing page (2026-10-06)

Requested after the role separation and before Phase 7, as new scope rather than a phase.

- **Tests:** a visitor cannot spend any merchant's AI allowance and cannot run the demo's cost up without limit; nothing on the page claims a feature that does not exist or a number we do not have; no existing route breaks.
- **Status (2026-10-06):** built. The demo is budgeted in four layers and the integration suite watches a real store's quota counters across the whole scenario to prove they never move. Prices are read from `GET /plans` rather than typed in, so the page cannot misstate what Stripe charges; the rupee figure is marked as a conversion at a stated rate. The brand palette is scoped to the page, with every contrast ratio measured and the brand orange restricted to large text because it measures 3.08 against white. Splitting the route tree cut the first-load bundle from 606 kB to 333 kB, and the three browser suites covering the admin, storefront and register routes were re-run to prove nothing broke. Covered by `demo-landing` (integration, 23) and the `landing` browser suite (45 checks). See `Landing_Page.md`.
- **Sign-off:** approved by ______ on ______

---

## Phase 7: Consolidation testing (what needs the whole system)

Per-phase tests are done by now. This phase adds what only makes sense on the finished product:
- A **coverage report** for the Jest suites (the move to Jest and Supertest was done on 2026-09-26).
- **One golden-path test** in Playwright: sign up, add a product, sell online, sell at the register, refund, buy a plan.
- **AI quota load test**: many simultaneous calls never exceed the limit.
- **Mobile responsiveness** of any screen added after 2026-09-26 (every earlier screen is covered by the `responsive` browser suite).
- **Security review** of the whole system, and a dependency audit.
- Performance check on a store with thousands of products.

**Done when:** all pass and the numbers are written into the report.

- **Status (2026-10-07):** done, with every number measured rather than estimated. Coverage 92.40% statements, 94.87% lines, 94.18% functions, 77.40% branches, now enforced as floors in `jest.config.js`. The golden path runs the whole journey through the real interface in 26 checks, and the stock figure proves the shared catalogue: 10, then 9 after the website sold one, 8 after the counter sold one, 9 again after the refund restocked it. The AI quota holds under 60 simultaneous callers, granting exactly the allowance and never letting a top-up balance go negative; the guard was temporarily removed to confirm the test has teeth, and the naive version granted 41 of 60 against a limit of 15. A shop with 5,000 products answers all ten measured operations within budget, worst case 73 ms. Mobile responsiveness now covers 32 screens at two widths in 65 checks, including every screen built after 2026-09-26. The security review found no vulnerability reachable by the running server and brought the Python service to zero outright; two non-blocking findings are recorded in the report. See `Phase7_Consolidation_Testing.md`.
**Sign-off:** approved by ______ on ______

## Phase 8: Deployment and documentation

- **Build:** Docker Compose for the whole stack, environment and secrets setup, final documentation, Gantt chart, Turnitin report.
- **Tests:** on a clean machine, `docker compose up` brings up the full stack with no manual fixes; a fresh database migrates; a smoke test (register, add product, buy) passes; backup and restore works; no secret in the repository history; every document is current.
- **Done when:** someone who did not build it can start it from the README alone.
**Sign-off:** approved by ______ on ______

---

## Decisions

1. **Baseline sign-off.** Your answer (2026-09-26): no gaps. Every gap is closed except real Stripe and real AI, which wait for keys only you can provide. Once those two pass, Phases 0 to 6 and Part A are ready for your sign-off. Both passed on 2026-09-29, and you approved Phases 0 to 6 and Parts A, B and C that day.
2. **Test style from Part B on.** Your answer: as recommended, Jest and Supertest from the start, committed with each part.
3. **Who approves.** Not answered; taken as you, until you say otherwise.
