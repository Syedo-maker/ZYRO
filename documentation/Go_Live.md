# Going live

What turns the free demo into a site real shops can rely on. The software is ready for these steps; each one needs the owners, because it needs an account, a payment or a signature. Do them in this order. Prices were looked up on 31 December 2026, partly from other sites than the provider's own: check the provider's page before paying.

| # | Step | Where | About |
|---|---|---|---|
| 1 | Buy a domain | Any registrar | $10 to $30 a year |
| 2 | API that never sleeps: in `render.yaml`, `plan: free` becomes `plan: starter` for `zyro-api` | Render | $7 a month |
| 3 | Redis that keeps carts and jobs over a restart: the same change for `zyro-redis` | Render | $10 a month |
| 4 | Main database with a 7-day history to go back in: Launch plan, history window set to 7 days | Neon | By use |
| 5 | Product database with daily backups: Flex cluster | MongoDB Atlas | By use |
| 6 | Pictures and receipts kept for good: `STORAGE_DRIVER=azure` on a normal paid account, soft delete on | Azure | By use |
| 7 | Email from your own domain: add the DNS records Brevo shows | Brevo and the registrar | Free to start |
| 8 | Error alerts: create a project, set `SENTRY_DSN` | Sentry | Free to start |
| 9 | Uptime alerts: check `https://api.<domain>/ready` every minute and the home page every five, alert by phone | Any uptime service | Free to start |
| 10 | Shops on their own domain: an access token (Account settings, Tokens) and the project's id (Project settings), set as `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` on Render | Vercel | Hobby allows 50 domains, and is not for commercial use: Pro from the first paying shop |
| 11 | Company name, address and contact email; Terms and Privacy read by a lawyer | `Public_Site_Details_To_Add.md` | |

The background jobs run inside the API, which is enough for the first shops. When the job queue grows, run `npm run start:worker` as a second Render service and set `RUN_WORKERS_IN_API=false`.

## The domain

Put the web app on `www.<domain>` (Vercel) and the API on `api.<domain>` (Render), and let the browser call the API directly:

- Vercel: `VITE_API_URL=https://api.<domain>/api/v1`, and add `https://api.<domain>` to `connect-src` in `frontend/vercel.json`
- Render: `PUBLIC_URL=https://api.<domain>`, `CORS_ORIGIN` and `STOREFRONT_URL` set to `https://www.<domain>`

Also set `VITE_SITE_URL=https://www.<domain>` on Vercel, so ZYRO's own visitors never wait while the app asks whose address they are on.

Both are one site to the browser, so staying logged in works as today. It also ends the known limit in `Deployment_Render_Vercel.md`: limits on wrong passwords then count each visitor, because Render sees their real address. Check it with the `RateLimit` test in that document.

## Shops on their own domain

With step 10 done, the price list offers it by itself. Try it once with a spare domain before telling anyone, on a Vercel preview of this branch or on the test copy, because three rules in `frontend/vercel.json` could only be checked here against Vercel's own tool, not on Vercel:

1. Add the domain in Settings, Web address, put the records in, and wait until the page says it opens the shop.
2. Open `https://<domain>/robots.txt` and `/sitemap.xml`: both must name that domain, not ZYRO's.
3. Send the domain's address to yourself in WhatsApp: the card must show the shop.

## Before opening sign-up

1. Make a copy of the whole setup for testing (a second Render, Neon and Atlas project). Release there first.
2. Rotate every key that was ever used in the demo.
3. Run `frontend/e2e/live-readonly.e2e.mjs` and `production-smoke.e2e.mjs` against the copy, then the first of them against the real site.
4. Restore last night's backup into an empty database and compare it with `ops/restore-check.sh`.
5. Invite 5 to 10 shops. Open sign-up when a month passes with no order, payment or stock that does not add up.

## Measured on 31 December 2026

On one development computer, the compiled server, 20 connections at once, no limits:

| Flow | Requests a second | 97.5% answered within | Errors |
|---|---|---|---|
| Browsing a shop | 234 | 177 ms | 0 |
| Cart and checkout total | 276 | 107 ms | 0 |
| Logging in | 11 (was 2) | 1.9 s | 0 |

Logging in is slow on purpose, so passwords cannot be guessed quickly. It runs beside the shops: with 10 people logging in without a pause, browsing answered 97.5% of requests within 84 ms. A small Render instance is slower than this computer; measure again there.

The main database was backed up and restored into an empty one: 58 tables, every row the same, 2 seconds. The product database was not part of this practice, because its tools were not on this computer.
