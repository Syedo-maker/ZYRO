# The platform admin account (2026-12)

ZYRO has one platform admin: the person who runs the platform itself. It is a separate account with
no shop. This guide says how it is made, how it is protected, and how to get back in.

## Platform admin and store owner, in short

- **A store owner** runs one shop. Everything they can see and change belongs to their own shop:
  products, orders, customers, staff. Every request checks, on the server, that the shop in the address
  is theirs (or that they are staff with the right permission). One owner can never see another
  owner's shop.
- **The platform admin** runs ZYRO. They see how each shop is set up and what it pays (never its
  customers or orders), the messages people sent, the background jobs and the market trends, and approve plan
  payments. They do **not** get into anyone's shop: a store's own pages return 403 for them too.
- **How the role is stored:** a field on the account, `platformRole` (`USER` or `SUPER_ADMIN`). It is
  read from the database on every admin request, so taking it away works at once.
- **How the role is given:** no web page, sign-up form or API can set it. Only the admin command,
  run on the operator's own computer with access to the database, can (`npm run admin -- create`).
  Tests prove that sign-up and account settings ignore a role sent with them, and that no API code
  writes it.
- **Two-step login** is open to every shop owner and member of staff (2027-01-01). For the admin it
  cannot be turned off on the site, because one admin login opens the whole platform.

## Where things are on the site

Sign in, then **Platform** in the left menu (only the admin sees it).

| Page | What it is for |
|---|---|
| **Platform** | What waits for you, this month beside last month, and the shops that sold in each of the last 12 months |
| **Shops** | Find a shop by its name, link, domain or its owner's email. "Need help" lists the ones to call |
| **Plan payments** | Approve or reject transfers |
| **Messages** | Questions, reports about shops, and feedback |
| **Background jobs** | Emails, reminders and clean-up that failed, and why. "Try again" does them again |
| **Market trends** | The weekly reports shops see, and Google Trends files for them |
| **Security** | The security log |

A shop needs help when: its own domain stopped working; it sold at least 10 orders in the last three
months and none for 14 days; a plan paid by transfer ends within 7 days; or it is 3 to 60 days old, never
sold and is not open (with or without products).

## Helping an owner

Open the shop under **Shops**. You see the owner, the plan and what is used of it, what keeps the shop from
opening, its domain, its plan payments and what was changed lately. You never see its customers or orders.

| Action | What happens |
|---|---|
| **Change plan** | Months are added to what is left of the same plan. Only the approvers of plan payments may do it. A shop with a Stripe subscription is refused |
| **Pause shop** | Customers see it as closed and the owner cannot open it. The owner reads your reason in the dashboard and by email. Emails to its customers that still wait are dropped. Orders and the register go on |
| **End the pause** | The shop opens again if it was open before |
| **Two-step login: Turn off** | For an owner who lost their phone and their recovery codes. Every device is logged out and they are emailed. **First make sure it really is the owner**: write to the email on the page, never to an address they give you |

Opening a shop's page (once a day) and every action are written in the shop's own **Activity**, where its
owner reads "ZYRO ..." without your name, and in the security log with your account.

## Making the admin account

Run this yourself, in your own terminal, in `backend/` of an up-to-date copy of the project:

```
npm run admin -- create
```

1. It asks for the database connection string at a hidden prompt (nothing shows while you paste), or
   uses `DATABASE_URL` if your terminal already has one. It never reads a `.env` file.
2. It shows only the database's host and name, and asks you to type `yes`.
3. It asks for your email, twice.
4. It asks for your password, twice, at hidden prompts. The password must:
   - be at least 14 characters;
   - not be a well-known password or the demo password;
   - not contain your email name, "zyro", "admin" or "password";
   - have at least 6 different characters.

   A password manager's generated password is ideal.
5. It makes a **new** account with the platform admin role and no shop.

It refuses:

- an email that already has an account (the admin must be a separate account);
- a second admin (there is only one);
- a demo address.

The password is stored only as the usual bcrypt hash. Nothing typed is printed, logged or kept in
your shell's history, because nothing is typed as part of the command.

Then sign in on the site and turn on two-step login (below).

The other commands, all run the same way:

| Command | What it does |
|---|---|
| `npm run admin -- list` | The platform admin's email, and whether two-step login is on |
| `npm run admin -- reset-password` | A new password, typed at hidden prompts; ends every session |
| `npm run admin -- disable-2fa` | Two-step login off (lost phone); ends every session |
| `npm run admin -- remove` | Takes the admin role away (the account stays, as an ordinary one) |

They only ever touch the platform admin. For any other account they answer "There is no platform
admin with this email. Nothing was changed."

Each command saves its change and its security log entry together, in one transaction. If anything
fails, for example a database copy that is missing the log table (an older Neon branch), nothing is
kept: no half-made admin, and no change without its log entry.

The old `npm run super-admin` can no longer make an admin. It can still list admins
(`--list`) or take the role away (`<email> --remove`).

## Two-step login

Turn it on in **Your account** (the menu at the top right), **Two-step login**. Shop owners and staff can use it too, and turn it off again; the platform admin's stays on.

1. Scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator,
   1Password and similar), or type the key shown under it.
2. Type the 6-digit code the app shows.
3. You get **10 recovery codes**, shown once. Save them away from your phone; a password manager is
   ideal.

From then on every sign-in asks for a code after the password. "Lost your phone? Use a recovery
code" takes one of the 10 instead. Each works once.

How it is kept safe:

- The app's secret is stored encrypted (AES-256-GCM, key `TWO_FACTOR_KEY` on the server).
- Recovery codes are stored only as hashes.
- Each app code works once.
- After 5 wrong codes, codes are refused for 15 minutes.
- The challenge between the password and the code lasts 5 minutes and cannot be used as a sign-in.

The server setting `TWO_FACTOR_KEY` must be set (32 random bytes, base64:
`npm run new-secret -- TWO_FACTOR_KEY`). If it is missing, two-step login is not shown in
Your account. Changing it later makes the stored secrets unreadable: turn two-step login off
for the admin first (`npm run admin -- disable-2fa`), change the key, and set it up again.

## Sign-in protections

| Protection | What it does |
|---|---|
| Same answer | A wrong password and an unknown email get the same answer in the same time. |
| Per address | 5 failed sign-ins per email per address, and 30 per address, in 15 minutes. |
| Lockout per email | 10 failed sign-ins for one email from any addresses in 15 minutes lock that email until the 15 minutes end. It is the same rule for every email, so the answer never tells which emails exist or which one is the admin. |
| Two-step codes | 5 wrong codes lock codes for 15 minutes. |
| Cookie | The sign-in cookie is httpOnly, Secure in production and SameSite=Lax, limited to `/api/v1/auth`. Access tokens last 15 minutes. |
| Security log | Every admin sign-in, sign-out and failed attempt, every password reset, every two-step change, and the account being made or removed. It records the start of the address (such as `203.0.113.x`) and the browser, never a password, code, token or secret. Read it under Platform, Security. |

One limit to know: behind the Vercel proxy the recorded address is often a Vercel server's (see Known
limits in `Deployment_Render_Vercel.md`).

## I forgot my password

**Way 1: by email.** This works once email (Brevo) is set up.

1. On the sign-in page, choose **Platform admin? Get back into your account**, type your email, and
   send.
2. Open the link from the email within 30 minutes. It works once.
3. Choose a new password. The admin rule applies: 14 characters or more.
4. With two-step login on, also type a code from your app, or a recovery code. Someone who only gets
   into your mailbox cannot take over the platform.
5. Every session is signed out. You get a "your password was changed" email, and the security log
   records the reset.

Until email is set up, the recovery page says plainly that no email can be sent, and nothing is sent.

**Way 2: from your terminal (works today).**

1. In `backend/`, run `npm run admin -- reset-password`.
2. Point it at the live database, as when making the account.
3. Type your email, then the new password twice at hidden prompts.
4. Every session is signed out, and the security log records it.

Nobody else, and no AI assistant, ever needs or sees the password.

## I lost my phone

1. Sign in with your password, choose **Lost your phone? Use a recovery code**, and type one of the
   codes you saved.
2. Under Platform, Security, make new recovery codes once you have the app again. Or, to move to a
   new phone, use the next step.

No codes left? Run `npm run admin -- disable-2fa` in your terminal. It switches two-step login off
and signs out every session. Sign in with your password, then set two-step login up again on the new
phone.

## I think someone else got in

1. **Change the password now:** Way 1 or Way 2 above. Every session is signed out at once (access
   tokens already handed out end within 15 minutes).
2. **Check the security log** (Platform, Security) for sign-ins, addresses or browsers that were not
   yours.
3. **Make new recovery codes.** If you think the phone or the codes leaked, run
   `npm run admin -- disable-2fa` and set two-step login up again.
4. **Change the server keys** in the hosting dashboard if you think the server itself leaked:
   - `JWT_ACCESS_SECRET` (signs everyone out);
   - the database password (Neon, then `DATABASE_URL` on Render);
   - `TWO_FACTOR_KEY` (after `disable-2fa`, as above).

   `npm run new-secret -- <NAME>` makes new values and says what each change does.
5. If the admin role itself is in doubt: `npm run admin -- list`, and
   `npm run admin -- remove` for anything that should not be there.

## Data

Migration `20261204090000_platform_admin_security` adds three tables and changes no existing table:

- `AdminTwoFactor`: the encrypted secret, when it was turned on, and the last code's window.
- `AdminRecoveryCode`: hashes only.
- `SecurityAuditEvent`: the security log. It has no link to the account, so it stays if the account
  is removed.

Rollback: `backend/prisma/rollbacks/20261204090000_platform_admin_security.down.sql`. That switches two-step
login off and deletes the security log, so export the log first.

## Tests

| Kind | File | What it covers |
|---|---|---|
| Backend integration | `tests/integration/platform-admin.test.ts` | the role cannot be chosen at sign-up or in settings; the create command's refusals and its one admin; sign-in, failure and sign-out in the log with no secrets; the per-email lockout, the same for unknown emails; two-step setup, codes once each, recovery codes once each, the code lock; the admin reset (code needed, admin rule, link not used up by a wrong try, sessions ended, "password changed" email, expired link refused); email not set up; the terminal commands refusing non-admins and ending sessions; admin pages 403 for an owner; the admin gets no store powers |
| Backend unit | `tests/unit/admin-security.test.ts` | RFC 6238 test vectors, replay and time window, the encrypted secret, recovery code format and hashing, the password rule, the address prefix, the challenge never passing as an access token, the hidden prompt (no echo, refuses a pipe), and that only the admin command writes the role |
| Frontend unit | `frontend/tests/twoFactorCode.test.ts` | what the code boxes accept |
| Browser | `frontend/e2e/admin-security.e2e.mjs` | turning two-step login on, signing in with a code and with a recovery code, the email reset with a code, the security log, an owner refused, and the 390px phone layout |
