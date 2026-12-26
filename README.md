# Vexora

Live security, SEO, performance and accessibility audits — with copy-ready fixes.

Vexora scans a public URL in roughly 15 seconds and returns a prioritised report:
headers, DNS and TLS, metadata, Core Web Vitals, accessibility and the exact patch
to ship. Reports can be exported as PDF, JSON or Markdown.

## Stack

- **Next.js 16** (App Router, Turbopack) + **React 19** + **Tailwind CSS 4**
- **Firebase Authentication** — email/password, Google and GitHub
- **Cloud Firestore** — per-account saved reports (optional; browser fallback)
- **Upstash Redis** — shared per-account audit quota (optional; in-memory fallback)
- **Vercel** — hosting and automatic deploys from `main`

## Project layout

```text
app/                 App Router pages and the /api/audit route
components/          Shared UI (nav, footer, report actions, auth sync)
lib/audit/           SSRF guard and audit engine
lib/checkers/        Security, SEO and performance checks
lib/auth/            Firebase auth provider, session mirror, auth-mode hook
lib/report/          Report formatting, PDF export, local + Firestore storage
firestore.rules      Firestore security rules (own reports only)
```

## Local development

```bash
npm install
cp .env.example .env.local   # optional for local preview
npm run dev
```

Open `http://localhost:3000`. Without Firebase environment variables the app runs
in a clearly-labelled device-local preview mode.

## Environment variables

All values are documented in `.env.example`. The important ones:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase web config (public identifiers) |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Shared audit quota and developer API rate limits across instances |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Monitored inbox shown on `/contact` and used as the default contact recipient |
| `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | Deliver `/contact` messages to the inbox through Resend |
| `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Deliver `/contact` messages to Gmail over SMTP with an App Password |
| `ADMIN_API_KEY` | Server-only admin secret. Accepted as `Authorization: Bearer`, `x-admin-key`, or exchanged for an HttpOnly session cookie when unlocking `/admin`; protects `GET/PATCH /api/contact/track` admin calls and `GET/POST/PATCH /api/admin/plans`, `GET /api/admin/plans/preview` and `GET /api/admin/health`. Rotating it invalidates every admin session |
| `NEXT_PUBLIC_KELVIQ_STANDARD_URL` / `NEXT_PUBLIC_KELVIQ_PRO_URL` | Preferred hosted Kelviq checkout links for each paid plan (fall back to legacy Lemon Squeezy URLs, then `/contact` upgrade requests) |
| `NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL` / `NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL` | Optional legacy hosted Lemon Squeezy checkout links used when the Kelviq URL is unset |
| `NEXT_PUBLIC_CRYPTO_GROWTH_URL` / `NEXT_PUBLIC_CRYPTO_PRO_URL` | Optional crypto checkout links; when unset the "Pay with crypto" action is hidden |
| `KELVIQ_WEBHOOK_SECRET` | Signing secret (`kq_whsec_...`) for `POST /api/webhooks/kelviq` and Kelviq deliveries on `/api/webhooks/lemonsqueezy` (verifies `webhook-id`/`webhook-timestamp`/`webhook-signature` HMAC-SHA256 hex) |
| `LEMONSQUEEZY_WEBHOOK_SECRET` | Signing secret for `POST /api/webhooks/lemonsqueezy` (verifies `X-Signature` HMAC-SHA256) |
| `LEMONSQUEEZY_GROWTH_VARIANT_ID` / `LEMONSQUEEZY_PRO_VARIANT_ID` | Optional variant ID mapping when webhook `custom_data.plan` is absent |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile bot check before audits and contact messages |

## Bot verification (Cloudflare Turnstile)

Live scans are the expensive part of Vexora, so both audit endpoints require a
Cloudflare Turnstile token when the two keys above are configured:

- The browser widget runs on `/audit` (inline security card before the scan
  starts), on `/battle` (inline before the form can submit) and on `/contact`
  (inline before a message can be sent). It renders the standard dark Turnstile
  checkbox (`theme: "dark"`, `size: "normal"`). Once a token arrives the card
  shows a brief Verified state and the audit starts automatically; failures and
  expired challenges offer an inline "Retry check" button. `api.js` is loaded
  explicitly without `async`/`defer` and rendered from its `onload` callback (no
  premature `turnstile.ready()` call).
- `/api/audit`, `/api/battle` and `/api/contact` call Cloudflare's `siteverify`
  endpoint with the token and the caller's IP **before** spending server time,
  account quota or email delivery. Tokens are single-use and expire after 300
  seconds; the client requests a fresh one for each attempt. Actions are pinned
  (`audit` / `battle` / `contact`) so a token minted for one form cannot be
  replayed against another.
- Missing or rejected tokens return `400` with `code: "captcha_required"` or
  `"captcha_failed"`; an unreachable Cloudflare returns `503` with
  `code: "captcha_unavailable"`.
- With both variables empty the feature is inert: local development, CI and
  previews keep working without Cloudflare credentials.

Create a free widget at https://dash.cloudflare.com → Turnstile, add the
production hostname (`vexora-audit.vercel.app`), then set the keys in Vercel.
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is public; `TURNSTILE_SECRET_KEY` is server-only.

## Contact inbox

`/contact` posts to `POST /api/contact`, which sends the message straight to the
configured Gmail inbox. Configure one delivery provider in Vercel (all names and
aliases are documented in `.env.example`):

- **Resend** (preferred): `RESEND_API_KEY`, optional `RESEND_FROM_EMAIL`.
- **Gmail SMTP**: `GMAIL_USER` + `GMAIL_APP_PASSWORD` (a Google App Password).

`NEXT_PUBLIC_SUPPORT_EMAIL` is the copyable inbox badge on the page and the
default recipient (`CONTACT_TO_EMAIL` overrides it). The sender's address is set
as `Reply-To`. The route caps payload size, sanitises and length-limits fields,
enforces a per-IP rate limit (5 messages per 10 minutes, Upstash-backed when
configured), silently drops honeypot submissions, and verifies Turnstile when
the keys above are set (action `contact`). A successful send returns a
`VX-XXXXXX` reference shown in the UI.

### Ticket tracking

Every delivered message gets a `VX-XXXXXX` reference (returned by
`POST /api/contact` and shown on the success card). When the Firebase Admin SDK
is configured, the route also writes a ticket to Firestore at
`contactTickets/{referenceId}` with `referenceId`, `status` (`Received`,
`In Progress` or `Replied`), `createdAt`, `updatedAt`, a short non-sensitive
`summary` for server-side context, `topic` / `topicLabel`, the sender `email`
(normalised lower-case, `""` when absent or invalid) and a public `adminNote`.
Browser clients have no access to that collection (`firestore.rules` denies it),
and the public tracker only sees a stripped view (reference, status, timestamps
and note — never the sender's name, email or message). The sender email is
returned only to the authenticated admin list so `/admin/tickets` can hand a
ticket off to `/admin/plans`. If ticket storage is unavailable the email is
still delivered and the form still reports success.

`/track` (or `/track?ref=VX-XXXXXX`) is the public tracking page. It shows the
`Received → In Progress → Replied` timeline, timestamps and any public admin
note, and refreshes itself while the tab is visible.

`GET /api/contact/track?ref=VX-XXXXXX` returns the public status. It is
rate-limited to 30 requests per minute per IP and always sends
`Cache-Control: no-store`:

```bash
curl "https://vexora-audit.vercel.app/api/contact/track?ref=VX-370689"
```

```json
{
  "referenceId": "VX-370689",
  "status": "In Progress",
  "createdAt": "2026-12-24T10:00:00.000Z",
  "updatedAt": "2026-12-24T10:05:00.000Z",
  "adminNote": "Looking into this now."
}
```

It answers `400` for a malformed reference, `404` when no ticket exists and
`503` when Firebase Admin storage is not configured or reachable.

To move a ticket and leave a public note, call `PATCH /api/contact/track` with
`Authorization: Bearer $ADMIN_API_KEY`, `x-admin-key: $ADMIN_API_KEY`, or the
admin session cookie minted by `/admin`. Set `ADMIN_API_KEY` in Vercel to a
long random value (for example `openssl rand -hex 32`); keep it server-only.
Without that env var the endpoint returns `503`; a missing or wrong credential
returns `401`. `status` is required. The optional `note` (max 320 characters) is
sent in the JSON body; omitting it keeps the existing note, and `""` clears it.

```bash
curl -X PATCH "https://vexora-audit.vercel.app/api/contact/track?ref=VX-370689" \
  -H "Authorization: Bearer $ADMIN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"status":"Replied","note":"Fixed and deployed — please refresh."}'
```

Valid `status` values are `Received`, `In Progress` and `Replied` (casing and
extra spaces are normalised). The response is the updated public ticket.

### Admin panel

The unified admin panel covers tickets, manual plan assignments and the plan
audit trail. Every page (`/admin`, `/admin/tickets`, `/admin/plans`,
`/admin/audit`) is marked `noindex` and shares one unlock gate:

- Entering `ADMIN_API_KEY` posts it to `POST /api/admin/session`, which
  verifies it server-side and sets a short-lived (8 hour) HMAC-signed
  `vexora_admin_session` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, and
  `Secure` in production). The token never contains the key, and rotating
  `ADMIN_API_KEY` invalidates all existing sessions.
- The raw key is never stored in `sessionStorage`, `localStorage`, a cookie or
  the client bundle. **Lock** calls `DELETE /api/admin/session` to expire the
  cookie; any `401` from an admin API locks the panel again.
- `GET /api/admin/session` reports the current signed-in state without a noisy
  `401`; `DELETE /api/admin/session` clears the cookie.

Server-side admin endpoints accept any of these credentials:
`Authorization: Bearer $ADMIN_API_KEY`, `x-admin-key: $ADMIN_API_KEY`, or the
signed session cookie from unlocking the panel.

`/admin/tickets` lists every ticket newest first (with status counts and a
manual Refresh). Each ticket card has a status dropdown, an optional public
note input (max 320 characters; an empty note clears it) and a **Save** button
that calls `PATCH /api/contact/track` and confirms immediately. The list comes
from the admin-only endpoint:

```bash
curl "https://vexora-audit.vercel.app/api/contact/track?all=true" \
  -H "Authorization: Bearer $ADMIN_API_KEY"
```

```json
{
  "tickets": [
    {
      "referenceId": "VX-370689",
      "status": "In Progress",
      "createdAt": "2026-12-24T10:00:00.000Z",
      "updatedAt": "2026-12-24T10:05:00.000Z",
      "adminNote": "Looking into this now.",
      "email": "customer@example.com"
    }
  ]
}
```

`all=true` requires the admin credential described above (503 when
`ADMIN_API_KEY` is unset, 401 for a missing or wrong credential) and returns
the admin list fields (`referenceId`, `status`, `createdAt`, `updatedAt`,
`adminNote` and `email`, with `adminNote` always present and `email` empty when
unknown or on legacy tickets), ordered by `createdAt` descending. The public
`ref` lookup never includes `email` or `adminNote`. Any other `all` value is
ignored and the request falls back to the public `ref` lookup.

Each ticket card shows the sender email chip when it is known and an
**Activate plan** link that opens `/admin/plans?email=…&ticketRef=…` (or
`uid=…` when no email exists), prefilling the plan form.

### Ops tooling (`/admin`)

- **Health strip** - `/admin` shows live status for Upstash Redis (PING
  latency), the payment webhook pipeline (latest stored `webhookEvents`
  entry) and Firestore. `GET /api/admin/health` (same admin auth) returns only
  status labels, latency and the latest event timestamp/status; env values,
  URLs, tokens and signing secrets never appear in the payload.

  ```bash
  curl https://vexora-audit.vercel.app/api/admin/health \
    -H "Authorization: Bearer $ADMIN_API_KEY"
  ```

- **Command palette** — press `Ctrl+K` / `Cmd+K` (or **Jump to…** in the admin
  header) to search and jump to `/admin`, `/admin/tickets`, `/admin/plans`,
  `/admin/audit` or `/pricing`. It is only available while the panel is
  unlocked and closes when you lock it.

- **Read-only plan preview** — `/admin/plans` resolves a Firebase uid or email
  through `GET /api/admin/plans/preview?identifier=<uid|email>` (also accepts
  `email=` or `uid=`) and shows the effective and stored plan, expiry with days
  remaining, billing source and today's shared audit usage (`used/limit`). The
  preview never writes: expired paid plans are not auto-downgraded and quota is
  not incremented. Unknown emails return `404`, invalid identifiers `400`, and
  missing storage `503`.

  ```bash
  curl "https://vexora-audit.vercel.app/api/admin/plans/preview?identifier=customer@example.com" \
    -H "Authorization: Bearer $ADMIN_API_KEY"
  ```

- **Safe presets** - one-click **30d Standard** and **30d Pro** presets fill the
  plan and 30 days; **Downgrade to Free** selects Free and leaves the days
  field untouched. Submitting a downgrade or revoke (anything to Free, or paid
  → lower tier) always asks for confirmation first. Ticket handoff prefill
  carries `email` (or `uid`) and `ticketRef` into the form.

- **Audit filters and CSV** — `/admin/audit` keeps the latest 50 entries and
  adds free-text search (id, uid, action, source, actor, ticket ref, event id
  and note), action, plan, source, and inclusive UTC `from` / `to` day filters,
  plus a filtered CSV export. CSV cells are RFC 4180 quoted with CRLF line
  endings and formula-injection prefixes (`'`) on text cells; the download is
  named `vexora-plan-audit-YYYY-MM-DD.csv` (UTC).

`/admin` is the overview with quick links, the ops health strip and the five
latest plan audit entries. `/admin/plans` provides the **Assign / Extend Plan**
form: enter a Firebase uid or account email, preview the account, pick `free`,
`growth` or `pro` (or a preset), optionally set days (default 30 for paid
plans), an optional ticket reference such as `VX-FA6D97` and a reason/note.
Submitting calls `POST /api/admin/plans` and refreshes the recent
`planAuditLogs` list underneath so local/PK upgrades can be verified without
curl. `/admin/audit` shows up to 50 recent audit entries latest-first.

## Plans, audit quota and billing

Plans are **Free** ($0, 2 audits/day, 10 API requests/min), **Standard** ($5/month,
5 audits/day, 30 API requests/min) and **Pro** ($15/month, 8 audits/day, 60 API
requests/min). Each payment grants **30 days of access** and paid plans downgrade
back to Free automatically at expiry. Entitlements live on `users/{uid}` in
Firestore as `plan`, `planExpiresAt` and `billingProvider`; helpers in
`lib/plans/` resolve the effective plan and persist expiry downgrades.

Every audit request must carry the auth provider's signed token. The API verifies
the Firebase ID token (signature against Google's published certificates, issuer,
audience, expiry) and requires a verified email before any scan starts:

- no token or an invalid token → `401`
- signed in but email not verified → `403`
- daily plan quota spent → `402` with `code: "audit_quota_exceeded"`, `plan`,
  `limit`, `remaining`, `retryAfter`, `resetAt` (ISO and Unix) and `upgradeUrl`

Web audits (`/api/audit`), battles (`/api/battle`) and Developer API scans
(`POST /api/v1/audits`) share one per-account counter keyed by the provider's
immutable user id and the UTC day (`audit:quota:<uid>:<YYYY-MM-DD>`). Limits are
Free 2, Standard 5 and Pro 8 per day, reset at 00:00 UTC, and are enforced
server-side. Responses include `X-Audit-Quota-Limit`, `X-Audit-Quota-Remaining`
and, when exhausted, `X-Audit-Quota-Reset` plus `Retry-After`. With
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set, the counter is shared
across every serverless instance. Without them the in-memory fallback resets when
an instance cold-starts.

### Checkout and upgrade rails

`/pricing` shows Free, Standard and Pro cards with server-derived account state
(`GET /api/account/plan`): the active plan gets an emerald border and
`YOUR CURRENT PLAN` badge, signed-in users see `Manage in account`, and paid
cards show stacked payment options:

- **Upgrade now** - `NEXT_PUBLIC_KELVIQ_STANDARD_URL` or
  `NEXT_PUBLIC_KELVIQ_PRO_URL` when configured, falling back to
  `NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL` / `NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL`,
  else `/contact?topic=upgrade&plan=<tier>&method=global`.
- **Pay with crypto** — shown only when `NEXT_PUBLIC_CRYPTO_GROWTH_URL` /
  `NEXT_PUBLIC_CRYPTO_PRO_URL` is configured for that plan.
- **Or pay another way** — `/contact?topic=upgrade&plan=<tier>&method=local`,
  which prefills the contact form for local / PK transfer arrangements.

`POST /api/webhooks/kelviq` (and Kelviq deliveries on
`/api/webhooks/lemonsqueezy`, which auto-detects the provider) verifies the
HMAC-SHA256 hex `webhook-signature` (`v1,...`) over
`<webhook-id>.<webhook-timestamp>.<raw body>` with `KELVIQ_WEBHOOK_SECRET`,
rejects timestamps older/newer than 300 seconds, returns `200` for signed
`test: true` deliveries without side effects, and claims event IDs in
`webhookEvents/{sha256(eventId)}` (plus an optional Redis NX lock) so retries
are idempotent. Unsigned verification probes get `401` once a secret is set.
Account identity comes from Kelviq metadata/custom fields (`uid`/`user_id`) or
`customer.customer_id` (Firebase uid), with a customer-email lookup fallback.

`POST /api/webhooks/lemonsqueezy` also keeps handling the legacy Lemon Squeezy
flow: it verifies the HMAC-SHA256 `X-Signature` over the raw body, claims the
event id in `webhookEvents/{sha256(eventId)}` inside a Firestore transaction
(plus an optional Redis NX lock) so retries are idempotent, then applies
subscription/order entitlement updates. Downgrade events
(`subscription_expired`, `subscription_paused`, `order_refunded`, or statuses
`expired`/`unpaid`/`paused`/`void`/`refunded`) set Free immediately; cancellations
keep the paid plan until `ends_at`; one-time `order_created` grants 30 days.
Unrelated events return `200` and are ignored.

Manual/local transfers are recorded with the protected admin endpoints. Auth
can be `Authorization: Bearer $ADMIN_API_KEY`, `x-admin-key: $ADMIN_API_KEY`,
or the HttpOnly admin session cookie from unlocking `/admin`:

```bash
curl -X POST https://vexora-audit.vercel.app/api/admin/plans \
  -H "Authorization: Bearer $ADMIN_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@example.com","plan":"growth","extendDays":30,"billingProvider":"manual","ticketRef":"VX-FA6D97","note":"PK transfer ref"}'
```

Body fields: either `uid` or `email` (an email is resolved to its Firebase uid
through Firebase Auth; `identifier` is also accepted and auto-detected),
`plan` (`free`, `growth` or `pro`), optional `extendDays` (1–3650; `days` is an
alias) or `planExpiresAt` (future ISO/epoch ms), optional `billingProvider`,
optional `ticketRef` (`VX-XXXXXX`, stored on the audit entry) and `note`. Each
change updates `users/{uid}` and appends a `planAuditLogs` entry in one
transaction. Without `ADMIN_API_KEY` and the Firebase Admin SDK the endpoint
returns `503`; missing or wrong credentials return `401`; an unknown email
returns `404`.

```bash
curl "https://vexora-audit.vercel.app/api/admin/plans?limit=25" \
  -H "x-admin-key: $ADMIN_API_KEY"
```

`GET /api/admin/plans` returns `{ "auditLogs": [...] }` from `planAuditLogs`
newest first (`limit` 1–100, default 25), using the same unified admin auth.
`/api/admin/plan` is an alias for the same GET/POST/PATCH handlers.

## Firestore

Saved reports sync to `users/{uid}/reports` when Firestore is enabled. Create a
database in the Firebase console, then publish `firestore.rules` (Rules tab, or
`firebase deploy --only firestore:rules`). If Firestore is unavailable, reports
stay in the browser and nothing breaks.

Audit history, the developer API and contact ticket tracking need the
**server-side Admin SDK**. Add a service account in Firebase console → Project
settings → Service accounts → Generate new private key, then set either
`FIREBASE_SERVICE_ACCOUNT_JSON` or the `FIREBASE_PROJECT_ID` /
`FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` trio. Without it the app still
works, but `/dashboard` history, `/api/v1/*` and `/track` report that they are
not enabled.

`GET /api/status` checks that the credentials actually reach Firestore:
`{"admin":"ready"}` means everything is wired up, `"unconfigured"` means the env
vars are missing, and `"error"` means they are present but rejected.

## Dashboard

`/dashboard` is the account workspace:

- **Overview** — score trend, average, latest delta, categories at risk.
- **Audits** — every scan from the app and the API, with search.
- **Audit detail** — category breakdown and priority fixes.
- **API keys** — create and revoke developer keys.

History is written server-side by `recordAudit()` in
`lib/audit/history-store.ts` (called from `/api/audit` and `/api/v1/audits`).
It is read-only in Firestore rules, so users can't forge their scores.

## Developer API

Public docs live at `/developers`. Endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/audits` | Run an audit for a URL |
| `GET` | `/api/v1/audits` | List recent audit summaries |
| `GET` | `/api/v1/audits/:id` | Fetch one audit + full result |
| `GET` | `/api/v1/keys` | List key metadata |
| `POST` | `/api/v1/keys` | Create a key (shown once) |
| `DELETE` | `/api/v1/keys/:id` | Revoke a key |

API keys use the form `vx_live_<keyId>_<secret>`; only a SHA-256 hash is stored
(`apiKeys/{keyId}`). Limits follow the account's effective plan:

- **Per API key burst:** Free 10, Standard 30, Pro 60 requests per 60-second window.
  The daily audit allowance (Free 2, Standard 5, Pro 8 per UTC day) is shared with
  web audits through the per-account quota above; `POST /api/v1/audits` returns
  `402 audit_quota_exceeded` when it is spent.
- **Per IP fallback:** 30 requests/minute. Applied to calls without a valid API
  key (missing, invalid or revoked) and to the session-authenticated key
  management endpoints (`/api/v1/keys`). Once an IP bucket is exhausted, further
  key lookups from that IP are rejected before reaching the database.

A blocked burst returns `429 Too Many Requests` with `Retry-After`, plus
`X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` (Unix
seconds). Successful and error responses include the same `X-RateLimit-*`
headers, and `POST /api/v1/audits` adds `X-RateLimit-Daily-Limit`, `-Remaining`
and `-Reset` (plus `X-Audit-Quota-*`) for the daily scan allowance. The limiter
(`lib/api-keys/rate-limit.ts`) reuses the Upstash Redis instance configured
through `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (for example the
`vexora-redis` database) when present, so budgets are shared across serverless
instances. Without those variables it falls back to a bounded per-instance
in-memory counter — set both in production.

## Checks

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`npm test` runs the Vitest suite in `lib/**/*.test.ts` (report formatting and
storage parsing, SSRF guard, and rate-limit fallback). CI runs the same four
commands on every push and pull request.
