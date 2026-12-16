# ZYRO: Production Readiness Programme

Started 2026-10-20. The goal is to take ZYRO from a working final year project to a product that can
be sold and run for real on Microsoft Azure.

This is a running record, one section per phase, kept alongside the work rather than written up
afterwards. Each phase ends with a test gate.

| Phase | Content | Status |
|---|---|---|
| 0 | Groundwork: skills, baseline | done |
| 1 | Rebrand ShopMind AI to ZYRO | done |
| 2 | One design system for the whole platform | done |
| 3 | Production hardening | done, awaiting review |
| 4 | Whole-system workflow tests | done, awaiting review |
| 5 | Azure deployment structure | done, awaiting review (nothing deployed) |
| 6 | Smoke tests on a local production stack | done, awaiting review |
| 7 | Documentation and handover | done, awaiting review |

## Decisions taken before starting

| Question | Decision | Why |
|---|---|---|
| Should storefronts wear ZYRO's colours or the merchant's own? | **The merchant's own.** ZYRO colours belong to the platform: the landing page, the dashboard, the register, the directory. | A storefront is the merchant's shop, not ours, which is how established platforms work. It also fixes a latent bug: `Tenant.themeColor` could be set but was never applied anywhere. |
| Which MongoDB on Azure? | **MongoDB Atlas, in an Azure region.** | Cosmos DB for MongoDB vCore supports weighted text indexes, but its text index is case-sensitive, which would silently change what product search returns. Atlas is genuine MongoDB and carries no such risk. |
| How many environments? | **Staging and production.** | Every change is proved on staging before it reaches paying merchants. |
| How far does the rename go? | **Everything a user sees.** "ShopMind AI" remains only as the academic project title in the proposal and report. | One product name everywhere a customer looks. |

## What the review found before any work began

Eight things a real deployment would hit, each verified in the code:

1. Uploads are written to the container's local disk, which Azure discards on every restart.
2. Payment receipts and voice notes are served from a public folder; bank-transfer receipts carry
   names and account details.
3. No graceful shutdown, so in-flight requests and AI jobs are cut off when a container stops.
4. No request timeout, so a request can hang indefinitely.
5. `/health` reports "ok" without checking any dependency.
6. The AI and cart-recovery workers run inside the API process and cannot scale on their own.
7. The frontend's 86 API calls are never checked against the server's routes, and response shapes are
   never checked against the contract.
8. The merchant's theme colour is stored and never applied.

Also on record: the Prisma migration checksum drift in the development database, the recommendation
model downloading itself again on every container start, and the rate limiter needing correct proxy
settings behind Azure's ingress.

A three-week-old backend error log added two more: the development Redis is the abandoned 5.0.14
Windows port while BullMQ wants 6.2 or later and Azure Managed Redis runs 7.x, and a second backend
started on a busy port crashed with an unhandled error rather than a clear message.

## Two Azure facts that changed the plan

- **Azure Cache for Redis can no longer be created.** Its creation cutoff for new deployments was 1
  October 2026, so ZYRO uses **Azure Managed Redis**. Compatibility with BullMQ is tested in Phase 6.
- **Cosmos DB for MongoDB vCore's text index is case-sensitive**, which is what decided the MongoDB
  question above.

---

## Phase 0: Groundwork

### Skills

Six skills were installed from Microsoft's official
[`microsoft/azure-skills`](https://github.com/microsoft/azure-skills) repository (MIT, Microsoft
organisation, commit `cf79ce8` of 2026-10-16): `azure-prepare`, `azure-validate`, `azure-deploy`,
`azure-storage`, `appinsights-instrumentation` and `azure-reliability`.

They were reviewed before installation. The prose contains no instruction to bypass confirmation or
send data anywhere, and requires the user's confirmation for destructive actions. The seventeen
scripts across them only invoke `az`, `azd` or `terraform` against the user's own subscription.
After installation, all 541 relative links inside them were checked and every one resolves.

No skill called "product engineering" fits this project. The one published under that name defers
all of its rules to another company's repository and cannot work without it; a broader
"senior engineer" alternative is an agent that orchestrates seventeen further skills. The practice is
applied throughout this programme instead, using the built-in code review and security review, the
`vibe-ship` deployment skill and the Microsoft reliability and observability skills.

### Baseline

Taken before any change, so every later phase can be measured against it.

| Measure | Value |
|---|---|
| Backend tests | 45 suites, 1725 tests, all passing |
| Backend coverage | 92.40% statements, 77.40% branches, 94.18% functions, 94.87% lines |
| Accessibility audit | 0 findings across 40 screen visits |
| Frontend entry bundle | 333.58 kB (101.97 kB gzipped); CSS 53.94 kB (10.15 kB gzipped) |
| Lint | 39 warnings, 0 errors |
| Screens photographed | 21 screens at 375 px and 1440 px, 42 screenshots |

The screenshots are taken by `frontend/e2e/visual-capture.e2e.mjs`, which also produces a
side-by-side comparison after a change (`baseline`, then `after`, then `compare`). They are kept out
of the repository as review material.

---

## Phase 1: Rebrand to ZYRO

### The rename

23 replacements across 14 files: the landing page's components, the page title and description, the
link-preview tags and image, the footer, the landing browser test, the README, and header comments in
the database schema and row-level security script, so the codebase uses one name.

"ShopMind AI" now appears only where it names the real file that was submitted,
`ShopMind_AI_Scope_Document.docx`, and in the README sentence about the university registration.
The implementation plan was renamed to Zyro on 16 December 2026.

The README now leads with the product, and its Project section records that ZYRO is registered at the
university under the academic title ShopMind AI.

### The API documentation

The opening of `openapi.yaml` described the API as "the contract draft for Phase 0, Module 3", built
so "different students" could work in parallel, and versioned it `0.1.0-draft`. An integrator reading
it should see a product. It now describes the API, states a **versioning policy** (additive changes
only within a major version; anything breaking ships as a new major version at a new path, with the
old one kept running), documents the **error format** (RFC 9457 problem documents, and that clients
should branch on `type`, never on the wording), and is versioned `1.0.0`.

Both new claims were checked against the code before they were written. The error claim holds: every
path, including request-parsing failures and unhandled errors, returns a problem document. A third
claim, that a breaking change "fails the build", was written and then **removed**, because there is no
CI yet. It belongs in the document once Phase 5 makes it true.

### Two defects found on the way

**The app's styling waited on Google.** The stylesheet imported its fonts from `fonts.googleapis.com`.
While running this phase's browser test, that host stopped answering from this machine while
`google.com` still loaded, and every page sat waiting for it. A merchant on a slow or filtered
connection would have seen ZYRO late or unstyled, and every visit told Google who was looking.

The fonts are now **self-hosted**: bundled through Vite from the `@fontsource` packages (all SIL Open
Font License 1.1, which permits commercial use), hashed, cached, and served from ZYRO's own origin. The
two `preconnect` tags pointing at Google were removed with them. The landing page now loads with
Google Fonts still unreachable, which is the proof that the dependency has gone. Each font file carries
a `unicode-range`, so an English page downloads only its few Latin files out of the 36 bundled.

**All 16 browser test suites depended on a package that was never declared.** Installing the font
packages made npm prune `playwright`, which had only ever been installed by hand. On a fresh clone, a
CI runner or a teammate's machine, not one browser test could have run. It is now a declared,
exactly pinned development dependency at 1.63.0, the version whose Chromium build (revision 1243) was
already downloaded here, so nothing had to be fetched again.

Since that kind of defect rarely comes alone, every import in both applications was then checked
against their `package.json` files. Nothing else was undeclared.

### The rolled Anthropic key

The key the user rolled was confirmed working with the real-API suite: both model tiers answered and
reported token usage, and nothing about the key's value was printed.

### Gate

| Check | Result |
|---|---|
| "ShopMind" in any source or user-facing file | none |
| Landing browser suite | passes, including with Google Fonts unreachable |
| Merchant sign-in and catalogue browser suite | passes |
| Accessibility audit | 0 findings across 40 screen visits |
| Contract test | 28 passed; `openapi.yaml` parses as ZYRO API 1.0.0 |
| Production dependency audit | 0 vulnerabilities |
| Lint | 39 warnings (the baseline), 0 errors |

### Raised for later phases

- **The footer says ZYRO is coursework, "not a registered company".** That was written to be honest
  during the project. Once ZYRO takes real merchants' money it is a business, and the footer should
  name who operates it. That is the owners' decision, not an engineering one.
- **There is no Terms of Service or Privacy Policy page.** A product that takes payments needs both.
  `Privacy_Notes.md` was written as the source for one. Planned for Phase 7.
- **Error `type` URIs use `zyro.dev`**, a domain the project may not own. They are identifiers and need
  not resolve, but they should sit on a domain ZYRO controls. Settled when the production domain is
  chosen in Phase 5.

---

## Phase 2: One design system for the whole platform

### Where it started

The platform had two colour systems that never met. The landing page used a private palette of its
own (dark green, cream, orange, terracotta), and the other 72 screens used an indigo palette. A
merchant who signed up on the green landing page arrived in an indigo dashboard: it looked like two
products.

### What it is now

One set of design tokens in `frontend/src/index.css`, in three layers:

1. **Primitives**: the raw palette (`--zyro-green-900`, `--zyro-terracotta-700` and so on). They are
   deliberately kept out of Tailwind's theme, so no utility like `bg-green-900` exists and no
   component can reach past what a colour is for to its value.
2. **Semantic tokens**: what a colour is for (page, card, text, brand, accent, the dark surface,
   success, warning, danger, AI). Every screen uses these. The names are the ones the app was already
   built on, so re-theming 72 screens was a change to one file, not to 72.
3. **Components**: the variant maps in `components/ui/`, built only from semantic tokens.

The landing page's 181 private colour classes were moved onto the same tokens and the private
palette was deleted. The eight hard-coded colours (in landing illustrations and two directory
fallbacks) became tokens; no hex colour remains in any component. The typefaces are Plus Jakarta Sans
for headings and IBM Plex Sans for text, everywhere, and the ZYRO wordmark is one component
(`Wordmark.tsx`) instead of being typed out separately in each place.

### Buttons

`components/ui/Button.tsx` has one set of variants for every surface: primary, accent, secondary,
danger, ghost, inverse, outline-inverse and outline, in three sizes. `buttonStyles()` gives the same
classes to links that look like buttons (Start free, Go to checkout), which must stay links for the
router and for screen readers. Every button now has the same visible keyboard focus outline.

Building it found a defect. A screen that wanted a smaller button passed its own height, such as
`h-10`, but the button already carried `h-11`. When two classes set the same property, the
stylesheet's order decides, not the order they are written in, and Tailwind orders them numerically,
so `h-11` always won (confirmed in the built CSS). **51 buttons** asked for 32, 36 or 40 px and all
rendered at 44 px, and the same happened to their padding. A caller's own height, padding, text size,
weight or focus colour now replaces the default, so those buttons are now the size their screens
asked for. That is a visible change, and it shows in the before/after screenshots.

### Every pairing measured

Each colour pairing was worked out with the WCAG formula before it was written, and the numbers are
recorded in the stylesheet's header. Two rules followed from them:

1. **No text hierarchy by opacity.** The landing page made secondary text by fading its green to 60%,
   and that measured 3.6 to 4.2:1, which fails. Each tier of text is now a real colour, measured on
   each surface it appears on.
2. **The brand orange is never text.** It measures 2.77:1 on the page. It is used for fills and
   decoration; accent-coloured text is terracotta (5.78:1) on light surfaces and a lighter orange
   (4.99:1) on the dark one.

### Merchant colours on storefronts

A storefront wears its merchant's own colour; the platform around it stays ZYRO's. The colour tokens
are CSS variables that every utility reads at run time, so a storefront sets four of them on its root
element (`lib/brandTheme.ts`) and everything inside it changes.

A merchant can pick any colour, including a pale yellow that white text would vanish on (1.4:1). So
the colour is deepened, keeping its hue, only as far as needed for text on it and brand-coloured text
around it to reach 4.5:1. A colour that already passes is used exactly as chosen. This was checked
against 5,010 colours (ten chosen, 5,000 random): none fell below 4.5:1, and 29% were used unchanged.
A new browser test, `e2e/brand-theme.e2e.mjs`, proves it in a real browser: a deep colour is used
as-is, a pale one is deepened and passes, a shop with no colour wears ZYRO's green, and the merchant's
dashboard keeps ZYRO's green.

Before this phase, the merchant's colour was stored and could be set in settings, but no storefront
ever showed it.

### The audit had been blind to colour

The accessibility audit reported zero findings while text-contrast failures sat on the landing page,
because it never measured colour. It now measures what the browser paints: every text element's
colour against its real background (translucent layers composited), with the large-text threshold,
and every form field's border against what surrounds it (WCAG 1.4.11). It also runs with reduced
motion, because the landing page's scroll animations had hidden half the page from it.

Its first honest run found **127 failures**:

- **Every form field in the product**: input borders measured 1.31:1 against the 3:1 that tells
  anyone a field is there. Fields now use a border token that measures 3.51:1 on a card.
- **29 kinds of landing text** made with opacity, from 3.6 to 4.2:1. All now use real colour tiers.

The audit's own shop now uses the pale yellow, so every storefront screen it visits is also a test
of the merchant-colour adjustment.

### Tests that had gone stale

Running every browser suite for this gate found three that were failing for reasons that had nothing
to do with ZYRO's code, and fixed them:

- **`phase1-auth-catalog`** checked that Space Grotesk loads. This phase replaced it with Plus Jakarta
  Sans, so the check now asserts that.
- **`roles-and-ideas`** looked for a "Shop / Start a store" chooser on `/`. That screen was replaced
  by the landing page in an earlier piece of work (commit b3bb90a), before this programme, and the
  suite was never updated. It now checks the landing page's two equivalent links and follows "Shop
  now" into the directory.
- **`stripe-discount` and `stripe-real`** selected a payment method on Stripe's own hosted page by
  its radio input. Stripe has since redrawn that page: each payment method is a row whose click
  target is a transparent button laid over it. Both suites now click where a person clicks, on the
  word "Card". Both were run against real Stripe in test mode, with the webhook forwarder, and pass.

### Gate

| Check | Result |
|---|---|
| Accessibility audit, now measuring colour | 0 findings across 40 screen visits, 1,640 text elements measured; the audit's storefront uses a pale yellow merchant colour |
| Merchant colour browser test (new) | 6 of 6 |
| Merchant colour derivation | 5,010 colours, none below 4.5:1 |
| Browser suites against the test server | all 18 pass: 577 checks |
| Password protection suite (rate limiting on) | 5 of 5 |
| Real Stripe suites (test mode, webhook forwarder) | `stripe-discount` 15 of 15, `stripe-real` 22 of 22 |
| Backend tests touching store branding | 124 of 124 |
| Type check and production build | pass |
| Lint | 37 warnings (baseline 39), 0 errors |
| Hard-coded colours in components | none |
| Before/after screenshots | 21 screens at 375 px and 1440 px, `frontend/e2e/shots/visual/compare.html`, for the owners' review |

Bundle: the entry script is 334.44 kB (102.65 kB gzipped), against 333.58 kB at the baseline. The
stylesheet is 73.45 kB, of which 21.47 kB is the 30 `@font-face` rules added in Phase 1 when the
fonts were self-hosted; the styles themselves are 51.98 kB, about 2 kB smaller than at the baseline.

Test data was removed afterwards with `cleanup-test-data.ts`; what remains is 10 stores and 17 users,
all real (the tenth, `anu`, was created on 2026-10-18, before this programme).

---

## Phase 3: Production hardening

Everything in this phase is about what happens when ZYRO runs on servers it does not control:
containers that restart, move and scale, dependencies that blink, and logs read by someone other
than the person who wrote the code.

### Files: off the container's disk, and receipts made private

**Before:** every upload (product images, bank-transfer receipts, voice notes) was written to the
API container's own disk and served from one public `/uploads` folder. In a container, that disk is
thrown away on every restart, so every image and receipt would have disappeared within days. And a
receipt, which carries the shopper's name and bank details, was readable by anyone who had or guessed
its address.

**Now:** `src/lib/storage.ts` stores files behind one interface with two drivers:

- **Azure Blob Storage** in production. Product images go in a `public` container (anyone may read a
  single image; nobody may list them) with a one-year cache. Receipts and voice notes go in a
  `private` container with no public access at all.
- **The local disk** for development, with private files in a separate folder that is never served.

The database now stores a **key** for a private file, never an address. Each time a merchant opens
their receipts or voice notes, the API signs a fresh link that works for an hour: a Blob Storage SAS
link in production (signed with the API's managed identity, so no storage key exists anywhere in its
configuration), or an HMAC-signed link on the local driver. A key names its store, and a receipt can
only be submitted for the store it was uploaded to.

The API refuses to start in production with the local driver, rather than lose files quietly.

`scripts/move-private-uploads.ts` moves receipts and voice notes uploaded before this change into
private storage and rewrites their rows. It reports first and changes nothing without `--apply`, and
running it again does nothing. It was proved on a throwaway store: the row was rewritten to a private
key, the file moved, the public copy deleted, and a row whose file was missing left untouched.

### A security hole found on the way

Uploads were saved under the extension of the file name the client sent, and checked only against
the content type the client declared. Both are chosen by whoever sends the request. So a web page
named `page.html`, declared as `image/png`, was stored as `.html` and served from the API's own
address: **stored cross-site scripting** on the same origin as the login cookie, which is enough to
take over an account.

An upload's type now comes from its first bytes (JPEG, PNG and WebP signatures), and its extension
from that type alone. Anything else is refused. Every file the API serves also carries a sandboxing
Content-Security-Policy, so whatever is in it can never run as a page. Tests send exactly that page
and check it is refused, and that a real PNG sent under a `.html` name is stored as `.png`.

### Every request ends

- **A backstop timeout.** A request not answered within 90 seconds gets a `503` with `Retry-After`.
  The longest legitimate wait is an AI generation (60 seconds), which has its own, shorter limit
  and answers first. The message does not say "nothing happened": a slow order may still complete
  after the answer, so the client is told to check before repeating it.
- **Node's own limits** close connections that never finish sending a request, and keep idle
  connections open longer than the load balancer does, so it never reuses one the API has closed.

### Starting and stopping cleanly

- **Two probes, deliberately different.** `/health` (liveness) checks nothing outside the process.
  `/ready` (readiness) checks PostgreSQL, MongoDB, Redis and storage, each within two seconds, and
  names any that fails. If liveness checked the database, one database blip would make Azure
  restart every API container at once, turning a short outage into a long one. Optional services
  (the AI provider, Stripe, the recommendation service) are not in readiness, because the API is
  built to keep working without them.
- **Graceful shutdown.** On SIGTERM, which Azure sends before stopping a container, readiness turns
  false so no new traffic arrives; the server finishes the requests in flight; workers finish the
  job they are running; then queues, Redis, MongoDB and PostgreSQL close, buffered telemetry is sent,
  and the process exits with code 0, all within 25 seconds (Azure allows 30).
- **Crashes.** An error nobody caught is logged in full and the process exits, so the platform starts
  a clean replacement rather than leaving a half-broken process serving requests.
- **A busy port** used to crash with a stack trace. It now exits with one line: the port is in use,
  and another ZYRO API is probably running.

### The workers in their own process

The AI generation, abandoned-cart, Growth Advisor and Trend Scout workers ran inside the API, so
they could not scale or restart on their own, and a burst of AI work competed with shoppers'
requests. They now have their own entry point, `src/worker.ts` (`npm run start:worker`), with its
own health endpoint. The same image runs either one. On a developer's machine they still run inside
the API, so one command starts everything. The schedules are registered under fixed ids, so two
replicas starting together still produce one run per period.

### Logs and telemetry

- **Structured logs.** Every log line is JSON on stdout (readable text on a developer's machine), the
  format Azure Container Apps sends to Log Analytics. Every request gets a line with its method,
  path, status and duration, and an id that is also returned as `X-Request-Id` (and in the body of an
  unexpected `500`), so a merchant can quote it and support can find that exact request.
- **Nothing secret in a log.** Authorization headers, cookies and guest session ids are redacted at
  the source, and request paths are logged without their query string, which can hold a signed link.
  A defect found here: **the API logged the full MongoDB connection string at every start.** On
  MongoDB Atlas that string contains the database password, which would have been copied into Azure's
  logs. Only the host is logged now, and a test checks it.
- **Application Insights**, through the Azure Monitor OpenTelemetry distro: requests, dependencies
  (HTTP, MongoDB, Redis) and exceptions, with the API and the worker named separately. It is off
  unless its connection string is set, so development and tests send nothing anywhere.

### The migration drift

The development database recorded different checksums from the migration files for 8 of its 18
migrations, which made `prisma migrate dev` demand a full reset (deleting all data). Two causes:

- **Line endings (6 migrations).** Git on Windows had checked them out with CRLF line endings after
  they were applied as LF. A new `.gitattributes` makes migration files LF on every machine, so this
  cannot recur, and nothing needed changing in the database.
- **Edited after applying (2 migrations, plus a failed first attempt of a third).** Before touching
  anything, the committed migrations were replayed into a throwaway shadow database and compared
  with the real one: **the schemas are identical.** Only the recorded checksums were stale, so those
  three rows were updated to match. `prisma migrate dev` now reports no drift.

This was the development database only. A production database is created from the committed files,
which now have the same bytes on every machine.

### Container images

There were none. Now:

- **Backend** (`backend/Dockerfile`): one multi-stage image for the API and the worker, on Node 24,
  running as a non-root user, with production dependencies only; and a separate `migrate` target that
  applies migrations and exits, so the running API never carries the Prisma CLI.
- **Recommendation service** (`recommendation-service/Dockerfile`): the embedding model and the
  Whisper speech-to-text model are **downloaded when the image is built**, and the service runs with
  Hugging Face switched off. Before, every container start downloaded the models again, started
  slowly, and could not start at all while Hugging Face was unreachable. Its dependencies are now
  pinned, and the test tools moved to `requirements-dev.txt`.

### Accepted for now

- **One advisory in a development tool.** `npm audit` reports a high-severity issue in
  `deepmerge-ts`, used by the Prisma CLI to merge its own configuration. It is a stack overflow on a
  self-referencing object, and ZYRO never passes untrusted input there. The fix needs Prisma 7, a
  major upgrade that deserves its own change and test run, so it is recorded here rather than done
  inside this phase.
- **`faster-whisper` was never installed in the local Python environment**, so on this machine voice
  notes have only ever been transcribed by the test fake. The production image includes it.

### Tested against the production image

The backend image was run the way Azure will run it: the API and the worker as two containers from
the same image, beside PostgreSQL 17, MongoDB 8, Redis 7 (the major version Azure Managed Redis
runs) and the Azurite Blob Storage emulator, with migrations applied to an empty database by the
`migrate` image first. 20 checks, all passing:

| Check | Result |
|---|---|
| Migrations on an empty PostgreSQL 17 | all 18 applied |
| `/health` and `/ready` | 200; readiness names PostgreSQL, MongoDB, Redis and storage, all ok |
| Product image | stored in the public container, served by Blob Storage with a one-year cache |
| A web page posing as a PNG | refused |
| Receipt | stored in the private container; its SAS link opens it; without the signature Blob Storage answers 403; submitted by key and read back; the merchant's list carries a fresh link that works |
| Worker | runs separately, and its three schedules are registered in Redis; the API started without workers |
| Logs | JSON lines, with no connection string, account key or password anywhere in them |
| Redis stopped | `/ready` 503 naming Redis; `/health` still 200; readiness recovered by itself when Redis returned |
| SIGTERM (`docker stop`) | API and worker both logged "shutting down" then "shutdown complete" and exited with code 0, in 0.6 s and 1.2 s |

In the first of these runs, storage also reported failing in the instant Redis was stopped (it timed
out at two seconds). Four further probes with Redis down showed only Redis failing, so it is recorded
here as seen once and not reproduced.

### Gate

| Check | Result |
|---|---|
| Backend test suite | 46 suites, 1,740 tests, all passing (baseline 45 and 1,725; the new suite is `lifecycle.test.ts`) |
| Production image, end to end | 20 of 20 (above) |
| Browser suites touching the changes | `partE-payments` 19, `partG-voice-bargain` 16, `phase1-auth-catalog` 25, `golden-path` 27: all passing |
| Contract test | 135 operations answered by the server |
| Python service tests | 20 of 20 |
| Migration drift | `prisma migrate dev` reports none; replayed migrations match the database exactly |
| A second API on a busy port | exits with code 1 and one plain line |
| Frontend type check, build, lint | pass; lint 37 warnings, 0 errors |
| **Recommendation service image** | **not built.** See below. |

**The recommendation service image could not be built on this machine.** Both attempts failed while
downloading Python packages: name lookups for `files.pythonhosted.org` failed repeatedly, and the
second attempt ended with a download that failed pip's integrity check (it had been cut short).
Downloading the same packages directly on this machine, outside Docker, failed the same way for 15
minutes. The connection, not the Dockerfile, is the cause, and the Dockerfile now retries slow
downloads. The image will be built and its models checked when the connection allows, or by the
build pipeline in Phase 5, and in any case before Phase 6's smoke tests, which need it.

Test data was removed afterwards (10 stores and 17 users remain, all real), together with the files
the deleted test stores had uploaded. `cleanup-test-data.ts` now deletes a store's files with it.

---

## Phase 4: Whole-system tests

The suites before this phase tested each module well, mostly one at a time. This phase tests the
seams: what the frontend asks for against what the server offers, what the server sends against
what the contract promises, the workflows against each other, and every request against the
services it depends on failing.

### Every response checked against the contract

`tests/helpers/conformance.ts` runs inside every integration test file (a Jest setup file). Every
JSON response the API sends in any test is checked against `openapi.yaml`: a success must be a
documented status for that operation and match its schema (required fields, types, formats, allowed
values), and every error must be an RFC 9457 problem document. A path the contract does not describe
is a violation too. The file fails, naming each violation.

It runs on the requests the suite already makes, which cover every module, so the contract is
checked against real scenarios rather than samples written for the purpose.

**Its first full run found 24 distinct violations, from two causes. The server was right both
times; the contract was wrong:**

- **Fields documented as always-strings that are `null` when unset**: a user's name (optional at
  sign-up), a store's logo and colour, a product's SKU, barcode and SEO text. A client generated from
  the contract would have crashed on the first product without a SKU. `Product` is now listed in full
  rather than built on `ProductInput`, because a request never sends `null` but a response does.
- **Payment methods.** The contract listed only the register's (`cash`, `card`, `stripe`,
  `other`), but orders also carry cash on delivery, bank transfer and gateway payments. Every order
  paid any of those ways broke the documented shape.

The run also writes `coverage/conformance.jsonl`, a record of which operations the suite exercised.

### Every frontend call checked against the contract

`tests/unit/ui-contract.test.ts` reads the frontend's source with the TypeScript compiler, finds
every call to `apiFetch` (133 of them), works out the method and path each one requests, including
paths built by helper functions, and checks that `openapi.yaml` documents exactly that operation.
All 133 do.

With the existing route test (every documented operation exists in the server), the three now hold
each other in place: the pages, the contract and the server cannot drift apart unnoticed.

### Journeys across every kind of user

`tests/integration/journeys.test.ts` runs one day in one shop, with every kind of person who uses
ZYRO, one after another, and checks the invariants between them after every step:

| Who | What they do |
|---|---|
| Owner | Sets up payments, two products, a clerk and a cashier |
| Guest shopper | Buys two cups by cash on delivery, without an account |
| Signed-in shopper | Buys the shawl by bank transfer and sends in the receipt |
| Clerk (`orders_write`) | Checks and accepts the receipt, records the delivery cash; is refused a refund and the register |
| Cashier (`pos_sell`) | Opens the drawer, sells a cup in the shop, closes with no difference; is refused the dashboard |
| Owner | Reads the dashboard, refunds the shawl with restock |
| Another owner | Sees none of it |
| Platform admin | Sees the store in the platform totals, and no customer data |

The invariants: stock always equals what was stocked, less what was sold and not returned, across
the online shop and the register together; every order adds up (items, less discount, plus tax and
shipping, equals the total); the dashboard's gross and net sales equal the orders and refunds; a
refund is never given twice; nothing reaches another store.

**It found a defect.** A signed-in shopper's first cash-on-delivery or bank-transfer order was
attached to no customer at all. A card payment creates the store's customer record and links it to
the shopper's account; the cash and transfer path only looked for an existing one. So the shopper's
order was missing from their own "My orders", and the merchant had no customer record for them.
Orders now create or link the customer exactly as card payments do. (The cash-on-delivery risk
check still uses only a customer that already existed, so a brand-new record cannot vouch for
itself.)

### When a dependency hangs

`tests/integration/dependency-failures.test.ts` makes each outside service hang, the worst kind of
outage because nothing fails, it just never answers, and checks the request still ends with
something a person can act on:

| Hangs | What the person gets |
|---|---|
| The AI provider | A 503 problem within the job timeout, and the store's AI allowance is not charged |
| The recommendation service (a server that accepts and never replies) | The product page loads, without recommendations, in under 1.5 s |
| Stripe | Checkout answers with the request-timeout 503 instead of hanging |

Auditing every outbound call for this found three with no limit of their own:

- **Anthropic.** The SDK waits up to 10 minutes. The API stops waiting after 60 seconds, but the
  worker kept the slot busy long after nobody was waiting. Now 25 seconds, one retry.
- **Stripe.** The SDK's 80 seconds a try, plus retries, could outlast the API's own 90-second limit,
  so a slow Stripe would have surfaced as a generic timeout. Now 20 seconds, one retry; Stripe calls
  carry idempotency keys, so a retry never charges twice.
- **SendGrid** had no limit at all. Now 10 seconds; the next scan tries again.

### Test mistakes, so they are not mistaken for findings

Building the journey also turned up three things that looked like defects and were not: order
statuses are lowercase in the API (`paid`, not `PAID`); collecting the cash for a delivery takes the
order straight to `completed`; and the dashboard is served from a five-minute cache that labels its
answer `cached`. The journey now checks that label instead of expecting a figure that is deliberately
up to five minutes old.

### The coverage floor, and a test that ended the run

The first gate run failed the coverage floor for functions (91.41% against 92%). The gap was Phase
3's: the shutdown sequence and the Azure Blob driver were proven against real containers, but no Jest
test ran them. Rather than lower the floor, two suites were added: the shutdown sequence, driven by
calling the handler a signal would call (Windows cannot deliver SIGTERM), and the Azure driver
against the Azurite emulator, including that a read-only link cannot overwrite a receipt.

The next run stopped early: a shutdown test let its shutdown finish after the test, and the real
`process.exit` ended Jest itself. The run reported success, because it was cut off rather than
failed. The test now waits for its shutdown, and the gate checks for that message as well as the
totals.

### Gate

| Check | Result |
|---|---|
| Backend suite | 51 suites, 1,769 tests, all passing, nothing cut short |
| Response conformance | every JSON response in every suite matches `openapi.yaml` (after the 24 contract fixes above) |
| Frontend calls | all 133 are documented operations |
| Journeys | 9 of 9 steps, every invariant holding |
| Dependency failures | 4 of 4 |
| Azure Blob driver, against Azurite | 5 of 5 |
| Coverage | 91.29% statements, 75.72% branches, 92.00% functions, 94.11% lines: every floor met (90, 75, 92, 92) |

---

## Phase 5: The Azure deployment structure

**Nothing has been created in Azure, and nothing has been deployed.** This phase is the structure:
the templates, the images and the pipeline, ready for the owners to run when they decide.

### The folder structure

| Path | What it is |
|---|---|
| `azure.yaml` | The Azure Developer CLI project: four services (web, api, worker, reco) and a pre-deploy hook that runs migrations |
| `infra/main.bicep`, `infra/main.parameters.json` | One environment (staging or production), switched by `isProduction` |
| `infra/modules/*.bicep` | Monitoring, identities, registry, Key Vault, storage, PostgreSQL, Redis, and the apps |
| `infra/scripts/release.sh` | A no-downtime release with automatic rollback, used by the pipeline |
| `infra/scripts/migrate.sh`, `.ps1` | Migrations for a manual `azd deploy` |
| `frontend/Dockerfile`, `frontend/nginx/` | The web image: the built site, and the one door to the API |
| `.github/workflows/ci.yml` | Every push and pull request: all tests against real databases, the frontend, the Python service, every image |
| `.github/workflows/deploy.yml` | Staging on every green `main`; production on a person's approval |
| `.azure/deployment-plan.md` | The decisions, as the Azure skills require |
| `documentation/Deployment_Runbook.md` | The order of operations, for the owners |
| `documentation/Azure_Cost_Estimate.md` | What it costs, per environment |

### What runs where

| Part | Azure service | Notes |
|---|---|---|
| web | Container Apps, public | Serves the site; forwards `/api` to the API |
| api | Container Apps, **internal only** | Reached through web; blue-green revisions |
| worker | Container Apps, no ingress | Scales on the AI queue's length |
| reco | Container Apps, internal only | Kept warm (model loading) |
| migrate | Container Apps job | One run per release, before the new API takes traffic |
| PostgreSQL | Flexible Server 17 | TLS required; admits only Azure services |
| MongoDB | MongoDB Atlas, same region | The decision of 2026-10-20 |
| Redis | Azure Managed Redis | No eviction; one endpoint (BullMQ needs both) |
| Files | Storage account | `public` and `private` containers; no account keys |
| Secrets | Key Vault | Apps read them by managed identity; nothing in configuration |
| Telemetry | Log Analytics, Application Insights | |

### One change to the approved plan, and why

The plan of 2026-10-20 named **Static Web Apps** for the frontend. Writing the templates showed it
would break sign-in: the refresh token is an `httpOnly`, `SameSite=lax` cookie on the API's origin,
so with the site and the API on two different Azure domains the browser would not send it, and
merchants would be signed out on every reload. The site and the API must share one origin, as they
already do in development through the Vite proxy.

The frontend is therefore a small nginx container that serves the site and forwards `/api` to the
API over the environment's private network. Two further gains: the API has no public address of its
own, and the proxy's timeout is set to outlast the API's longest legitimate wait. The decision and
its reasoning are recorded in `.azure/deployment-plan.md`.

### Security, by construction

- **No keys anywhere in configuration.** Two user-assigned managed identities (one for the API side,
  one for the recommendation service) pull images, read secrets and use storage. The storage account
  refuses account keys outright; private file links are signed with a user delegation key.
- **Every secret in Key Vault**, read through Key Vault references; an optional integration (Stripe,
  Anthropic, SendGrid) is wired in only when its secret is supplied.
- **The API is not on the internet.** Only the web app is.
- **The site sends a strict Content-Security-Policy** (scripts only from ZYRO itself, no framing),
  HSTS, and a permissions policy that allows the microphone (voice notes) and nothing else.
- **The pipeline has no Azure password.** It signs in with OpenID Connect, one identity per
  environment, each with access to its own resource group only.

### Releases

`infra/scripts/release.sh`, run by the pipeline for each environment:

1. Pin traffic to what is live.
2. Run migrations with the new build. If they fail, stop; nothing new is running.
3. Update the worker and the recommendation service.
4. Start new revisions of the API and the site with no traffic, and wait until they are healthy.
   Their readiness checks the databases, Redis and storage.
5. Move traffic, then smoke-test the live site.
6. On any failure from step 3: move traffic back to the previous revisions (seconds, no rebuild),
   restore the previous worker and recommendation images, and fail the release.

Production receives the **exact images staging tested**, copied between registries, never rebuilt.
Migrations must be backward compatible with the release before, because the old revisions keep
serving during a release and after a rollback.

### The vibe-ship audit

The `vibe-ship` audit of the images found no critical or high issue. It asked for a `HEALTHCHECK`
in the backend and recommendation service images, which both now have (the backend's serves the API
and the worker from one image, so the URL is configurable). Its one low finding, an apt cache not
cleaned in the same layer, was a false positive: the cleanup is in the same `RUN`, on the next line.

### Validation

| Check | Result |
|---|---|
| `bicep build` (Bicep CLI 0.48.1) | compiles, **0 warnings**; every resource type and API version recognised, including Azure Managed Redis |
| `bicep lint` | clean |
| Workflows and `azure.yaml` | parse |
| Release and migration scripts | `bash -n` syntax check passes |
| `actionlint` | **not run**: its image could not be downloaded (the same network failures as Phase 3) |
| Images | web, api (and worker), migrate and the recommendation service all build; the recommendation image loads both its models with networking switched off |
| A real `azd provision` | **not run, deliberately**: nothing is created in Azure until the owners say so |

---

## Phase 6: Smoke tests on a local production stack

### The stack

`compose.yaml` runs ZYRO on one machine the way Azure runs it: the same four images, `NODE_ENV=production`,
the web container as the only door to the API, the worker in its own container, migrations as a
one-off container before the API starts, PostgreSQL 17, MongoDB 8, Redis 7 with eviction off (as on
Azure Managed Redis), and Blob Storage through the Azurite emulator. Every secret in it is a
throwaway for that machine.

```sh
docker compose up -d --build      # then http://localhost:8080
node frontend/e2e/smoke.e2e.mjs   # the smoke test
docker compose down -v            # remove it all, data included
```

### The smoke test

`frontend/e2e/smoke.e2e.mjs` goes through the front door only, as a visitor would, and checks what
only the assembled system can show: every container healthy and migrations completed first; the
security headers; the API answering through the proxy with a request id; a merchant staying signed
in across a reload (the reason the site and the API share one origin); a product image served by
Blob Storage; a receipt stored privately, opened by a signed link and refused without one; the
recommendation service answering; a real browser with no script errors and nothing blocked by the
security policy; and the API restarting with its data intact after a clean shutdown. The same script
runs against any deployment with `BASE=https://<site>`.

### What it found

The first run failed three checks, and **two were real defects in Phase 5's security policy**, the
kind that only show in a real browser against the real images:

- **The site's fonts were blocked.** The build inlines the smallest font files into the stylesheet
  as `data:` URLs, and the policy allowed fonts from the site itself only. Fixed: `font-src 'self' data:`.
- **Receipts and product images could not load locally.** The policy allowed images from any HTTPS
  address (right for Azure, where Blob Storage is HTTPS), but the emulator serves plain HTTP. The
  policy is now a template with a `FILES_ORIGIN` setting for where files come from when it is not
  HTTPS; it is empty on Azure.

One more fix came from making the stack work at all: **file links need two addresses** when the API
and the browser reach storage differently (inside Docker the API sees `azurite:10000`, the browser
`localhost:10000`). `AZURE_STORAGE_PUBLIC_URL` now rewrites the address in the links the API hands
out; a SAS signature does not cover the host, so they stay valid. The same setting is how a CDN or a
custom files domain will be put in front of Blob Storage later.

The third failure was the test's own: it asked whether the web container was healthy seconds after
restarting it. It now waits for health checks to settle. It also no longer counts the 401 the
sign-in page correctly receives when it asks whether a session already exists; script errors and
blocked content still fail it.

### CI's first run

Opening the Phase 5 pull request ran the new CI on GitHub for the first time. The frontend, Python
and image jobs passed. The backend job failed before running a test: **MongoDB 8.0 refuses to start
on Linux 6.19 or newer** (MongoDB's issue SERVER-121912), the kernel GitHub's Ubuntu 24.04 runners
had just moved to. The backend job now runs on Ubuntu 22.04, with a note to move back once MongoDB
ships the fix. Production uses MongoDB Atlas and is not affected.

### The recommendation image, at last

The connection that failed in Phase 3 recovered, and the image built: 2.97 GB with 525 MB of models.
Run with networking switched off entirely, it loads both the embedding model and the speech model,
which is the proof that nothing is downloaded at start any more.

### Gate

| Check | Result |
|---|---|
| Smoke test against the production images | **31 of 31** |
| Containers | all nine up; every health check passing; migrations exited 0 before the API started |
| Whole stack stopped (`docker compose stop`) | every service exited 0, in 1.8 seconds |
| Recommendation image, no network | both models load |
| Backend suites touching the file links | 4 suites, 201 tests, all passing |

---

## Phase 7: Documentation and handover

### What was written

| Document | For | What it holds |
|---|---|---|
| `README.md` | Anyone opening the repository | The product first; running it three ways (developer, local production stack, Azure); tests; a map of the documentation |
| `documentation/Architecture.md` | Engineers | A diagram of the system, each part, where data lives and why, one request end to end, environments, testing layers |
| `documentation/adr/` | Engineers, later | Eight decisions that would be expensive to reverse, each with context, alternatives and consequences |
| `documentation/Deployment_Runbook.md` | The owners, on deployment day | Phase 5; the order of operations onto Azure |
| `documentation/Operations_Runbook.md` | Whoever is on call | Where to look, queries, alerts to set up, what to do for each kind of failure, rotating secrets, restoring the database, the reviewer's checklist |
| `/terms`, `/privacy` (pages in the app) | Merchants and shoppers | The Terms of Service and the Privacy Policy |

### The Terms of Service and the Privacy Policy

Both are pages in the app, linked from the landing page footer, the sign-up form ("By creating a
store you agree to...") and every storefront's footer. Who runs ZYRO and how to reach them come from
one constant (`frontend/src/lib/legal.ts`), which the footer now uses too, so the three can never
disagree. They carry the details the site already published: the two of you, and the contact email
already in the footer. Nothing was invented.

The Privacy Policy was written from the code, not from a template, and checked against it. That
check removed three overstatements from the first draft: it had said no IP address is ever held (the
rate limiter holds one for its window, at most an hour), that backups expire within 14 days (true for
PostgreSQL, not necessarily for Atlas), and that email is sent only when a shop switches it on (no
such switch was confirmed). It states plainly what a reader would want to know and might not expect:
bank-transfer receipts are read by an AI provider; voice notes are transcribed on ZYRO's own servers
and only the text goes to AI; shoppers' order details are held for the shop, which is the seller.

**They need a qualified review before launch.** They are written to be accurate and readable, not by
a lawyer. Three things in them are commitments the owners make by publishing: answering data requests
within 30 days, telling merchants before a change that affects them, and the choice of Pakistani law.

### Found on the way

**The first CI run on GitHub with MongoDB working** (after Phase 6's fix) passed 49 of 51 backend
suites. The two that failed relied on the developer's own `backend/.env` for Stripe settings, which a
clean CI machine does not have: one written in Phase 4, one older. Both now set test-only values
themselves, and were re-run locally with `.env` hidden and every Stripe, AI and email key removed.

**Two flaky checks.** Two final full runs each failed one bargaining test: both checked that a
product's floor price (700) never reaches a shopper by searching raw JSON for the text "700", and each
run happened to produce a random id containing those digits (a store id with "...o70012...", a session
id with "...c7000..."). They would have failed at random, whatever the code did. Both now check the
values themselves, ids aside.

**One hang that did not come back.** In one full run the dependency-failure suite's AI test timed out
after 120 seconds, which its own 3-second request limit should make impossible. It passed in four runs
of the suite alone, in a run of the exact sequence of suites that preceded it, and in every full run
before and since. Its cause was not found, and this record does not pretend otherwise. Each request in
that suite now has its own 15-second limit, so if it ever happens again the failure names the call that
stalled.

### Gate

| Check | Result |
|---|---|
| Accessibility audit, with the two new pages | **0 findings** across 44 screen visits, 1,832 text elements measured |
| Browser suites touching the footer and sign-up | `landing` 54, `phase1-auth-catalog` 25, `golden-path` 27, `responsive` 65, `partE-payments` 19: all passing |
| Frontend type check, build, lint | pass; lint 37 warnings, 0 errors |
| Final full backend run, every fix in | **51 suites, 1,769 tests, all passing**; coverage 92.32% statements, 77.31% branches, 93.60% functions, 94.80% lines |
| The three suites CI failed, run with `.env` hidden and no keys | all passing |
| **CI on GitHub** (pull request #26, a clean machine with no secrets) | **all four jobs pass**: backend (every test, the contract checks, the coverage floors), frontend, Python, and every production image |

---

## Where the programme ends

| Phase | Pull request | State |
|---|---|---|
| 1. Rebrand to ZYRO | #20 | open, awaiting the owners' review |
| 2. One design system | #21 | open; the owners' screenshot review is part of its gate |
| 3. Production hardening | #22 | open |
| 4. Whole-system tests | #23 | open |
| 5. Azure deployment structure | #24 | open; nothing deployed |
| 6. Local production stack and smoke test | #25 | open |
| 7. Documentation and handover | this branch | open |

Each pull request is stacked on the one before and is merged in order, by the owners.

### Defects found and fixed across the programme

Not counting test mistakes, which are recorded where they happened:

1. Stored cross-site scripting through uploads (Phase 3).
2. The MongoDB connection string, with its password on Atlas, logged at every start (Phase 3).
3. Receipts (names, bank details) in a public folder; uploads on a disk that containers discard (Phase 3).
4. Migration drift that made `prisma migrate dev` demand a database reset (Phase 3).
5. 51 buttons rendering larger than their screens asked for (Phase 2).
6. Every form field's border too faint to see (1.31:1) and 29 kinds of landing text below 4.5:1 (Phase 2).
7. The merchant's colour stored but never shown (Phase 2).
8. 24 places where the API contract did not match the server (Phase 4).
9. A signed-in shopper's first cash or transfer order missing from their own orders (Phase 4).
10. Outbound calls to Anthropic, Stripe and SendGrid without time limits (Phase 4).
11. A sign-in that would not have survived a reload on two domains, caught before deployment (Phase 5).
12. A security policy that blocked the site's own fonts and file images (Phase 6).
13. Tests relying on a developer's own `.env`, and a test that failed at random (Phase 7).

### Still open, for the owners

- **Merge** pull requests #19 to #26, in order.
- **Review** the Phase 2 before/after screenshots.
- **Decide** what the footer says about who runs ZYRO, and have the Terms and Privacy Policy
  reviewed by someone qualified, with the operator's legal name filled in (`frontend/src/lib/legal.ts`).
- **Choose** the Azure subscription and region, and say go; then `Deployment_Runbook.md` from step 0.
- **Upgrade Prisma to 7** in its own change, to clear the one accepted audit advisory.
- **Delete the old Anthropic key** in the Anthropic console (rolled on 2026-10-20).
