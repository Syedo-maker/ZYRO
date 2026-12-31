# Send feedback (2026-12)

People can tell ZYRO what they think, ask a question or report a shop without leaving the site. A platform
admin reads it all in one inbox, **Messages**.

## The contact page (2027-01)

`/contact` has one short form with two choices, and no published address:

- **Ask a question:** a message and an email to answer to. For someone signed in, the email is filled in.
- **Report a shop:** the same, and the shop's name or link. A shop's policies page has "Report this shop to
  ZYRO", which fills that in.

Both land in the same inbox as feedback, as the types **Question** and **Report**, without stars (`rating` is
empty). The limits, the honeypot and the privacy rules below are the same. An admin answers from their own mail
program: the email in an open message starts one.

## Where the button is

- **Landing page:** in the footer, under the contact lines.
- **Owner dashboard:** in the header, next to "Browse shops".
- **Demo stores:** in the shop's footer, next to Privacy and Terms. Only stores whose address starts
  with `demo-scout-` show it. A real merchant's shop never does.

The button opens a small form (a modal dialog). It works on a 390px phone, from the keyboard, and with
a screen reader:
- The stars and the type are real radio buttons, so the arrow keys work.
- Every error is announced and tied to its field, and the first field to fix gets the focus.
- Escape closes the form.
- An unsent message is still there when the form is opened again.

## The form

| Field | Rule |
|---|---|
| Rating | 1 to 5 stars, required |
| Type | Bug, Idea, Confusing or Praise, required |
| Message | 10 to 1000 characters after trimming, required |
| Email | Optional, only for a reply ("We use it for nothing else") |

These are added automatically:
- **Page:** the path only, such as `/store/abc`. A query string or a `#` part can hold a link token
  (a password reset, a review link), so they are never sent.
- **App version:** the build day and the commit, such as `20261203.ab12cd3`. It reads `local` when the
  build did not know its commit.

There are no screenshots and no file uploads.

After sending, the form says thank you. A failed send shows a friendly message and keeps everything
that was typed.

## What is stored, and who reads it

The form says this in a short note under the fields.

- **Stored:** the rating, the type, the message, the email if given, the page path and the app version.
- **Account:** if the sender is signed in, their account is linked; otherwise nothing links the
  message to a person.
- **No IP address is stored,** not even in the rate-limit counters (see below).
- **Who reads it:** feedback belongs to the platform, not to any store. Only platform admins can read
  it, and the server checks that on every request, from the database. Store owners, staff and shoppers
  cannot.
- **Account export and erasure:** feedback is part of a person's data. `npm run customer-data`
  exports it (without the admin notes) and erases it: messages sent while signed in, and messages that
  gave the same email. If an account is deleted any other way, the link to it is cleared and the
  message stays anonymous.

## Abuse protection

- **Per address:** 5 messages an hour (`RATE_LIMIT_FEEDBACK_IP_MAX`). The counter's key is a keyed hash
  (HMAC with the server's secret) of the address and the current day, never the address itself. It
  disappears when its one-hour window ends.
- **Per signed-in account:** 10 messages a day (`RATE_LIMIT_FEEDBACK_USER_MAX`).
- **Honeypot:** a hidden field people never see. A form that fills it in gets the same thank you, and
  nothing is stored.
- **Server checks:** every rule above is checked again on the server
  (`backend/src/modules/feedback/feedback.validation.ts`), whatever the browser sends.

Behind the Vercel proxy, address counters follow Vercel's servers rather than each visitor (see Known
limits in `Deployment_Render_Vercel.md`). The per-account limit and the honeypot are not affected.

## Safety of the text

Feedback text comes from anyone, so it is treated as untrusted everywhere.

- **In the app:** the inbox shows every message as plain text. It is never HTML, never Markdown and
  never a link, so `<script>`, `<img onerror>` and `[x](javascript:...)` show as the characters typed
  and do nothing.
- **In the CSV export:** a cell a spreadsheet would run as a formula gets a `'` in front, so it opens
  as text. That means a cell starting with `=`, `+`, `-`, `@`, `|`, `%`, a tab or a carriage return,
  also after spaces. Commas, quotes and line breaks are quoted, with quotes doubled.

## The inbox (platform admins)

Go to **Platform**, then **Messages** (`/admin/platform/feedback`).

- **At the top:** the total, how many are New, Seen and Done, the average rating, and a count by type,
  across all feedback.
- **Search:** looks in the message, the email, the page and the admin note.
- **Filters:** type, rating, status, and a date range in UTC. They are kept in the address bar, so a
  filtered view can be bookmarked or shared with another admin.
- **Pages:** 25 messages per page, newest first.
- **Open a message:** to read it in full, with the page, the app version, the reply email and the
  account. Set its status (New, Seen, Done) and an internal note. The sender never sees the note.
- **Export CSV:** downloads the filtered messages (at most 5,000), UTF-8 with a byte order mark so
  spreadsheet programs read Urdu and emoji correctly.

The platform admin account is made with `npm run admin -- create` in `backend/` (see `Platform_Admin.md`).

## API

| Method and path | Who | operationId |
|---|---|---|
| `POST /api/v1/feedback` | anyone | `platform_feedback_send` |
| `GET /api/v1/platform/feedback` | platform admins | `platform_feedback_list` |
| `GET /api/v1/platform/feedback/export.csv` | platform admins | `platform_feedback_export` |
| `GET /api/v1/platform/feedback/{id}` | platform admins | `platform_feedback_get` |
| `PATCH /api/v1/platform/feedback/{id}` | platform admins | `platform_feedback_update` |

Details are in `backend/openapi.yaml`.

## Data

- One table, `Feedback` (migration `20261203120000_feedback`). `20270315090000_contact_messages` lets `rating` be empty.
- The link to the account is cleared if the account is deleted.
- To undo the migration: `backend/prisma/rollbacks/20261203120000_feedback.down.sql`. Export the inbox
  first, because the rollback deletes every message.

## Settings

Nothing has to be set. Both limits have defaults:

| Setting | Default |
|---|---|
| `RATE_LIMIT_FEEDBACK_IP_MAX` | 5 per address per hour |
| `RATE_LIMIT_FEEDBACK_USER_MAX` | 10 per account per day |

No email is sent for new feedback. Read the inbox instead.

## Tests

| Kind | File | What it covers |
|---|---|---|
| Backend integration | `tests/integration/feedback.test.ts` | Anonymous and signed-in sending, every validation limit, the honeypot, the limits per address and per account (with no raw address in Redis), admin-only access (visitors, owners and shoppers refused), filters, search, pages, status and note, CSV formula protection |
| Backend unit | `tests/unit/feedback.test.ts` | The CSV cell rules and the message rules |
| Backend integration | `tests/integration/data-lifecycle.test.ts` | Export and erasure include feedback |
| Frontend unit | `frontend/tests/feedback.test.ts` | The form rules, the page sent as a path only, the inbox helpers |
| Browser | `frontend/e2e/feedback.e2e.mjs` | Sending from the landing page, the dashboard and a demo store; errors; a failed send keeps the text; the phone layout; the admin filters, opens, marks Done and exports; hostile text never runs; an owner cannot open the inbox |
