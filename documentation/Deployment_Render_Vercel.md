# Deploying the demo on Render and Vercel

This is the free-plan setup: the web app on Vercel, the API and its background jobs on Render, and
MongoDB on Atlas. The Azure setup for a real launch is in `Deployment_Runbook.md`.

| Part | Where | Defined in |
|---|---|---|
| Web app | Vercel, Root Directory `frontend` | `frontend/vercel.json` |
| API and background jobs | Render web service `zyro-api` | `render.yaml` |
| PostgreSQL | Neon free project, Frankfurt | `DATABASE_URL` |
| Redis | Render Key Value `zyro-redis` | `render.yaml` |
| MongoDB | MongoDB Atlas free cluster | `MONGODB_URI` |

## How the two sites work together

The browser only talks to the Vercel address. Vercel forwards `/api/*` to Render, so the sign-in cookie
belongs to the web app's own site and stays `SameSite=Lax`. This also works in browsers that block
third-party cookies. Leave `VITE_API_URL` unset on Vercel.

`frontend/vercel.json` names `https://zyro-api-knul.onrender.com`. If Render gives the service another
address, change it there (four places) before relying on the site.

Direct calls from the web app to the API are also supported, but are not the recommended setup: set
`VITE_API_URL` on Vercel, `COOKIE_SAME_SITE=none` on Render, and add the API address to `connect-src`
in `frontend/vercel.json`. Browsers that block third-party cookies will then sign people out on reload.

Stores are addressed by path: `/store/<store id>`. There are no store subdomains, so the free
`*.vercel.app` address is enough and needs no wildcard domain.

## Settings

Render creates `JWT_ACCESS_SECRET`, `COD_PHONE_PEPPER` and `METRICS_TOKEN` itself, and fills in
`REDIS_URL`. Enter the rest once in the Render dashboard:

| Name | Value comes from | Needed |
|---|---|---|
| `DATABASE_URL` | Neon, the direct (not pooled) connection string | Yes |
| `MONGODB_URI` | Atlas connection string | Yes |
| `PUBLIC_URL` | The Render service's `https://` address | Yes |
| `CORS_ORIGIN` | The Vercel `https://` address, no trailing slash | Yes |
| `STOREFRONT_URL` | The same Vercel address | Yes |
| `STORAGE_DRIVER` | `azure` or `local`, see Storage below | Yes |
| `AZURE_STORAGE_CONNECTION_STRING` | Azure storage account, Access keys | With `azure` |
| `ANTHROPIC_API_KEY` | Anthropic console | For AI features |
| `EMAIL_PROVIDER`, `BREVO_API_KEY`, `BREVO_FROM_EMAIL` | Brevo | For email |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe, test mode only | For plan billing by card |
| `SHOPPER_CARD_PAYMENTS` | `true` or `false` (default `false`) | Leave it out. `true` lets shoppers pay shops by card, and that money goes to ZYRO's own Stripe account, not to the shop. |
| `PLAN_PRICES`, `PLAN_PAYMENT_METHODS`, `PLAN_APPROVER_EMAILS`, `PLAN_REFUND_INSTRUCTIONS` | You, see `Pro_Plan_Payments.md` | For Pro plan payments by transfer |

Leaving an optional group empty switches that feature off with a clear message. The API refuses to
start only when a required setting is missing.

### Visitor addresses (rate limits)

Visitors reach the API two ways, and each visitor must get their own rate limits on both:

- Straight at the Render address: Render's own two proxies stand in front, so `TRUST_PROXY=2`. A
  visitor cannot choose their address here: anything they type into `X-Forwarded-For` is ignored.
- Through the site's `/api` address: Vercel forwards the request. Its `X-Forwarded-For` list cannot be
  counted: a live test (2026-12-03) showed Vercel keeps an address the visitor typed into that header,
  in the visitor's own place. The web app marks each forwarded request with the header `x-zyro-edge`,
  set from its `EDGE_PROXY_SECRET` setting (`frontend/vercel.json`). Only when the API's own
  `EDGE_PROXY_SECRET` matches does it read the visitor from `X-Real-IP`. The same test showed that
  `X-Real-IP` reaches the API as a Vercel server's address, not the visitor's, so this does not yet
  give each visitor their own counter. See Known limits below.

Set `EDGE_PROXY_SECRET` to the same random value (at least 32 characters) on Vercel (Production and
Preview, type Sensitive) and on Render. Never commit it. To change it, set the new value on both and
redeploy both. If it is missing on either side, the API behaves as if the header were not sent.

To check it, send a few requests to `/api/v1/stores/slug-availability?slug=x` and read the
`remaining=` count in the `RateLimit` response header. Through the site, one visitor's requests
should count down one bucket, also when the request carries a made-up `X-Forwarded-For` or
`X-Real-IP`. Straight at the Render address, made-up headers should not start a fresh bucket either.
Test from a connection with one public address: some internet providers send one computer's traffic
out through several addresses, which looks like several visitors. One `curl` command with several
addresses reuses a single connection.

## If a database string is ever exposed

A connection string holds the database password. If one is ever pasted somewhere public or shared
by mistake, treat the password as known to others:

1. **Reset the password in Neon:** project zyro, branch main, Roles, `neondb_owner`, Reset password.
   The live API cannot open new database connections from this moment, so do the next steps straight
   away. Reset it on any other branch made from main too (each branch keeps its own copy of the role).
2. **Copy the new connection string** from Neon (Connect: branch main, database `neondb`,
   `neondb_owner`), the same kind as before. Render's `DATABASE_URL` uses the **direct** host:
   connection pooling off, no `-pooler` in the host. Never paste it into a chat, a ticket or a file
   in the repository.
3. **Update Render:** zyro-api, Environment, `DATABASE_URL`, then Save and deploy (or deploy after
   saving). It is the only Render setting that holds it. Vercel, GitHub and CI hold no database
   string.
4. **Update your private copy** of the string, if you keep one (for example your secrets file).
5. **Verify:** `/health` and `/ready` (postgres, mongodb, redis and storage all "ok"), the read-only live
   test, and that the deploy log shows the start-up database step (`prisma migrate deploy`) finished.
   The data is not touched by any of this.

## Known limits

- Behind the Vercel proxy, the rate-limit counters follow Vercel's servers, not each visitor. One
  visitor's requests can be spread over several counters, and visitors who reach the same Vercel
  server can share one. Nobody can fake an address: a made-up `X-Forwarded-For` or `X-Real-IP` is
  ignored on both paths, and the `x-zyro-edge` secret cannot be guessed. At demo traffic the effect
  is small. It ends when the site gets its own domain (`Go_Live.md`).

## Free-plan limits

These are the limits Render published when this was written. Check them again before relying on them.

- The API sleeps after 15 idle minutes and takes about a minute to wake. Open the site before a demo.
- Scheduled background jobs do not run while the API sleeps.
- PostgreSQL is on Neon's free plan (it never expires; 1 GB per project, compute sleeps after 5 idle
  minutes and wakes on the next query). Render's own free PostgreSQL is not used because it expires
  after 30 days.
- Free Key Value is kept in memory only. A restart loses carts, queued jobs and rate-limit counters.
- The disk is temporary. See Storage below.
- There is no shell and no pre-deploy step, so migrations run in the start command.

## Storage

Use Azure Blob Storage if an Azure for Students account is available: set `STORAGE_DRIVER` to `azure`
and enter `AZURE_STORAGE_CONNECTION_STRING`. The storage account must allow public access to blobs,
because product pictures are public; receipts and voice notes stay in the private container. The API
creates both containers when it starts.

Otherwise set `STORAGE_DRIVER` to `local`. Files then live on the temporary disk and disappear when the
service restarts or wakes from sleep, including new product pictures and payment receipts. The app
says so next to every upload control. The seeded demo products are not affected, because their pictures
are served by the web app from `/demo-assets`.

### The Azure storage in use

Created on 2026-11-19 in the Azure for Students subscription. Your subscription only allows Austria East,
Poland Central, Sweden Central, East Asia and India South Central; Austria East (Vienna) is about 10 ms
from Render's Frankfurt servers.

| Item | Value |
|---|---|
| Resource group | `zyro-demo-rg`, Austria East |
| Storage account | `zyrodemouploads`: StorageV2, Standard LRS, Hot tier |
| Security | HTTPS only, minimum TLS 1.2, no copying to other tenants |
| `public` container | Anonymous read of single files only (no listing): product pictures, logos, banners |
| `private` container | No anonymous access: receipts and voice notes, opened only by signed links that expire |
| CORS | `GET` and `HEAD` only, from `http://localhost:5173` and the Vercel address |

Settings for Render:

| Name | Value |
|---|---|
| `STORAGE_DRIVER` | `azure` |
| `AZURE_STORAGE_CONNECTION_STRING` | Azure portal: Storage accounts, `zyrodemouploads`, Security + networking, Access keys, key1, Connection string, Show, then copy |

Paste the connection string straight into Render. Never put it in a file, a chat or a screenshot. If it
is ever exposed, select Rotate key on the same page and enter the new connection string in Render.

Once the Vercel address is known, allow it to read logo colours in Theme Studio (one rule, read only):

```
az storage cors add --services b --methods GET HEAD --origins https://<vercel address> --allowed-headers "*" --exposed-headers "*" --max-age 3600 --account-name zyrodemouploads
```

Uploaded files live in the storage account, not on Render, so a restart, a redeploy or deleting the
Render service does not lose them.

Cost at Azure's prices on 2026-11-19 for Austria East: $0.0196 per GB per month stored, $0.054 per
10,000 uploads, $0.0043 per 10,000 reads, and the first 100 GB per month sent to visitors free. A
demo (1 GB, 2,000 uploads, 100,000 views) comes to about $0.08 a month.

Budget alert: the budget is set in the Azure portal under Cost Management, Budgets, on the Azure for
Students subscription. It sends an email when spending reaches its thresholds. A budget only warns; it
does not stop anything. When the student credit runs out, Azure disables the subscription.

To stop all charges, delete the resource group. This permanently deletes the storage account and every
uploaded file in it:

```
az group delete --name zyro-demo-rg --yes
az group exists --name zyro-demo-rg
```

The second command prints `false` once everything is gone. In the portal: Resource groups,
`zyro-demo-rg`, Delete resource group, then type its name to confirm.

## Demo data

The free plan has no shell, so run the seed once from your own computer, in `backend/`, with
`DATABASE_URL` set to Neon, `MONGODB_URI` to Atlas, and `REDIS_URL` to any Redis you can reach (a local
one is fine, nothing is kept there):

```
DEMO_IMAGE_BASE_URL=https://<vercel address>/demo-assets npm run seed:demo
```

Set those values and a private `DEMO_PASSWORD` in your terminal, not in a file in the repository. The
seed refuses a hosted database without it. See `Demo_Data.md` for what it creates.

## Automatic deploys (active since 2026-12-08)

Both sites deploy by themselves from the `main` branch of `Syedo-maker/ZYRO`. Nobody needs to start a
deploy by hand. The Render and Vercel GitHub apps can see this one repository only.

- **API on Render (`zyro-api`):** a merge to `main` starts a deploy once the commit's GitHub checks
  (CI) have passed. In the dashboard this is "Auto-Deploy: After CI Checks Pass". A commit whose
  checks fail is never deployed. Pull request previews are off.
- **Web app on Vercel (`zyro-web`):** a merge to `main` starts a production deploy. Pull requests get
  a preview deploy. Previews are behind Vercel's own login, and a pull request from a fork needs
  approval before it builds.
- Render only deploys when something in `backend/` changes. A merge that touches only the web app or
  the documentation leaves the API as it is (checked 2026-12-10: #104 changed only `frontend/` and
  Render did not deploy).
- Vercel builds every merge to `main`, whatever it changes, because no folder filter is set (seen
  2026-12-08: #103 changed only `render.yaml` and a backend test, and Vercel still deployed). The
  site's content is the same; it only costs a build.
- The database is still updated before the server starts. Render's start command runs
  `prisma migrate deploy` first. If a migration fails, the new server never starts.

### If a deploy fails

- **Render:** the old version keeps serving. A failed build, a failed migration or a failed
  `/health` check marks the deploy as failed, and the previous successful deploy stays live with no
  downtime.
- **Vercel:** a failed build never becomes the live site. The previous production deploy keeps
  serving.

Either way, fix the problem in a new pull request. Its merge deploys again by itself.

## Rolling back a release

Prefer a revert pull request: in GitHub, open the merged pull request, click Revert, and merge the
new pull request once CI is green. Both sites then deploy the reverted code by themselves.

Use a rollback only when the live site is broken and you cannot wait for CI.

**Render (API):**

1. Dashboard, `zyro-api`, Events. Next to an earlier deploy marked live, click Rollback.
2. A rollback from the dashboard **turns automatic deploys off** for the service, so that a new
   merge cannot bring the broken code back.
3. Fix or revert the code on `main`, then switch automatic deploys back on: Settings, Auto-Deploy,
   "After CI Checks Pass".

Know before you roll back:

- The free plan keeps only the two most recent previous deploys for rollback.
- A rollback also brings back that deploy's environment variables. Setting changes made since then
  (a new key, for example) are lost until the next normal deploy.
- A rollback does not undo database migrations. The older code must still work with the newer
  database, so check the migrations added since that deploy first.

**Vercel (web app):**

1. Dashboard, `zyro-web`, Deployments. Filter by `main`, open the previous production deploy, then
   click Instant Rollback. The free (Hobby) plan can roll back to the immediately previous
   production deploy only.
2. After a rollback, Vercel **stops putting new merges live**. Merges to `main` still build, but
   they do not replace the rolled-back site.
3. Once the fix is merged, open that new deploy and click Promote (or run `vercel promote <deploy
   address>`). This puts it live and switches automatic go-live back on.

## Checking a deployment

The live site is checked **read-only**: no check may create, change or delete a shop, user, product,
order, feedback or payment record, and no check sends email (owner's rule, 2026-12-03).

```
cd frontend
WEB=https://<vercel address> LIVE_CHECK_EMAIL=... LIVE_CHECK_PASSWORD=... DEMO_PASSWORD=... node e2e/live-readonly.e2e.mjs
WEB=https://<vercel address> PUBLIC_STORE_SLUG=demo-scout-video-showcase node e2e/public-content.e2e.mjs
```

Set the values in your terminal, never in a file in the repository. `live-readonly` checks, on a
desktop and a 390px phone screen:

- **The hosts:** security headers, robots.txt, the sitemap, and no test routes.
- **The sign-up form:** up to the form only, including the Store URL helper. It is never sent.
- **The fixed live test account:** it signs in with a protected cookie, stays signed in after a
  reload, then signs out.
- **The shop pages:** the demo store, a product page, the cart page, and the checkout page with cash
  on delivery and bank transfer and no card.
- **The staff pages:** the demo owner's, Manager's and Cashier's pages load.

The only things it touches are its own sign-in sessions and one item in a guest cart (temporary,
never an order), so that checkout shows its payment choices.

The live test account is a shopper account with a reserved `@example.com` address: no shop, no admin
role, and it can never receive email. Its password is kept in the owner's private secrets folder.

`e2e/production-smoke.e2e.mjs` creates accounts, stores, products and orders, so it refuses to run
against anything but this machine (a local rehearsal).
