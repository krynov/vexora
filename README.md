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
lib/auth/            Firebase/Supabase provider, session mirror, auth-mode hook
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
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Shared 5-audits-per-24h quota across instances |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Optional monitored inbox; empty routes to `/contact` |

## Audit access and quota

Every audit request must carry the auth provider's signed token. The API verifies
the Firebase ID token (signature against Google's published certificates, issuer,
audience, expiry) and requires a verified email before any scan starts:

- no token or an invalid token → `401`
- signed in but email not verified → `403`
- verified account over quota → `429` with `Retry-After`

The free plan allows **5 audits per account, then a strict 24-hour cooldown**, keyed by the
provider's immutable user id. With `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` set, the counter is shared across every serverless
instance. Without them the in-memory fallback resets when an instance cold-starts.

## Firestore

Saved reports sync to `users/{uid}/reports` when Firestore is enabled. Create a
database in the Firebase console, then publish `firestore.rules` (Rules tab, or
`firebase deploy --only firestore:rules`). If Firestore is unavailable, reports
stay in the browser and nothing breaks.

## Billing

Pro is a waitlist, not a checkout. There is deliberately no payment link until an
entitlement backend exists: taking a payment without upgrading the account would
be worse than waiting. Billing needs a provider account, a webhook with signature
verification, and an entitlement record the app can enforce.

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
