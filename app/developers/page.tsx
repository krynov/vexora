import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  Gauge,
  KeyRound,
  Lock,
  Radar,
  Terminal,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Vexora API — audit any site from your code",
  description:
    "Run Vexora's real-time website audit from CI, a CLI or your app. Bearer-key auth, structured JSON results and plan-based rate limits (10/30/60 requests per minute).",
  alternates: { canonical: "/developers" },
};

const ENDPOINTS = [
  {
    method: "POST",
    path: "/api/v1/audits",
    description: "Run a new audit for a public URL and get the full result back.",
  },
  {
    method: "GET",
    path: "/api/v1/audits",
    description: "List your recent audits (summaries only). Optional ?limit=1–100.",
  },
  {
    method: "GET",
    path: "/api/v1/audits/:id",
    description: "Fetch one audit's summary and full check results.",
  },
  {
    method: "GET",
    path: "/api/v1/keys",
    description:
      "List your keys (dashboard session only — signed-in ID token, not an API key).",
  },
  {
    method: "POST",
    path: "/api/v1/keys",
    description:
      "Create a key (dashboard session only). The full key is returned once at creation.",
  },
  {
    method: "DELETE",
    path: "/api/v1/keys/:id",
    description: "Revoke a key immediately (dashboard session only).",
  },
];

const ERRORS = [
  { code: "401", meaning: "Missing, invalid or revoked API key." },
  { code: "400", meaning: "The URL is missing, too long, or not a public http(s) URL." },
  {
    code: "402",
    meaning:
      "Daily audit allowance spent (Free 2, Standard 5, Pro 8 per UTC day). The body includes plan, limit, remaining, retryAfter and resetAt — upgrade at /pricing.",
  },
  { code: "429", meaning: "Burst rate limit reached — wait Retry-After seconds, then try again." },
  { code: "502", meaning: "The target site couldn't be fetched. It may be offline." },
  { code: "503", meaning: "The API isn't enabled on this deployment (Admin SDK missing)." },
];

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-black/50 p-4 text-xs leading-relaxed text-slate-300">
      <code>{children}</code>
    </pre>
  );
}

export default function DevelopersPage() {
  const base = siteUrl;

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <p className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
          <Code2 size={13} />
          Vexora API
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Audit any site from your code
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-400">
          The Vexora API runs the same real-time audit as the app — security headers, DNS, TLS,
          SEO, performance and accessibility — and returns structured JSON you can gate a deploy
          on, chart, or store.
        </p>

        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/dashboard/api-keys"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
          >
            <KeyRound size={15} />
            Create an API key
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            Open dashboard
            <ArrowRight size={15} />
          </Link>
        </div>

        <section className="mt-10 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Lock size={17} className="text-amber-400" />
            Authentication
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Every request needs an API key in the <code className="rounded bg-black/40 px-1 py-0.5 text-xs">Authorization</code>{" "}
            header. Keys start with <code className="rounded bg-black/40 px-1 py-0.5 text-xs">vx_live_</code> and are
            only shown once when you create them — Vexora stores a hash, never the key itself.
          </p>
          <CodeBlock>{`Authorization: Bearer vx_live_<key_id>_<secret>`}</CodeBlock>
          <p className="mt-3 text-xs text-slate-500">
            Create, rotate and revoke keys from{" "}
            <Link href="/dashboard/api-keys" className="text-amber-300 hover:text-amber-200">
              Dashboard → API keys
            </Link>
            . Key management runs on your signed-in session, so an API key can never mint or
            revoke other keys.
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Radar size={17} className="text-amber-400" />
            Quickstart
          </h2>
          <p className="mt-2 text-sm text-slate-400">Run an audit with a single request:</p>
          <CodeBlock>{`curl -X POST ${base}/api/v1/audits \\
  -H "Authorization: Bearer $VEXORA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://example.com"}'`}</CodeBlock>
          <p className="mt-4 text-sm text-slate-400">The response contains a summary and the full result:</p>
          <CodeBlock>{`{
  "id": "5f0c…",
  "audit": {
    "id": "5f0c…",
    "hostname": "example.com",
    "overallScore": 9.1,
    "failCount": 2,
    "warnCount": 5,
    "fixCount": 3,
    "categories": [{ "id": "security", "title": "Security", "score": 9.5 }]
  },
  "result": { "overallScore": 9.1, "categories": [ … ], "fixes": [ … ] }
}`}</CodeBlock>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Terminal size={17} className="text-amber-400" />
            Endpoints
          </h2>
          <p className="mt-2 text-sm text-slate-400">Base URL: <code className="rounded bg-black/40 px-1 py-0.5 text-xs">{base}</code></p>
          <ul className="mt-4 space-y-2">
            {ENDPOINTS.map((endpoint) => (
              <li
                key={`${endpoint.method}-${endpoint.path}`}
                className="rounded-lg border border-white/10 bg-black/20 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                      endpoint.method === "GET"
                        ? "bg-sky-400/10 text-sky-300"
                        : endpoint.method === "POST"
                          ? "bg-emerald-400/10 text-emerald-300"
                          : "bg-rose-400/10 text-rose-300"
                    }`}
                  >
                    {endpoint.method}
                  </span>
                  <code className="text-xs text-slate-200">{endpoint.path}</code>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{endpoint.description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Gauge size={16} className="text-amber-400" />
              Rate limits
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Per-key burst limits follow your plan:{" "}
              <span className="font-semibold text-slate-200">Free 10</span>,{" "}
              <span className="font-semibold text-slate-200">Standard 30</span> and{" "}
              <span className="font-semibold text-slate-200">Pro 60 requests/minute</span>. Scans
              share your account&apos;s daily audit allowance (Free 2, Standard 5, Pro 8 per UTC day,
              reset at 00:00 UTC). Requests without a valid key, and the session-only key
              management endpoints, are limited to{" "}
              <span className="font-semibold text-slate-200">30 requests/minute per IP</span>. A
              blocked burst returns <code className="text-xs">429 Too Many Requests</code>; an
              exhausted daily allowance returns <code className="text-xs">402</code> with{" "}
              <code className="text-xs">code: &quot;audit_quota_exceeded&quot;</code>.
            </p>
            <ul className="mt-3 space-y-1.5 text-xs text-slate-400">
              <li><code className="break-words rounded bg-black/40 px-1 py-0.5">X-RateLimit-Limit</code> — allowed requests in the burst window</li>
              <li><code className="break-words rounded bg-black/40 px-1 py-0.5">X-RateLimit-Remaining</code> — requests left in this window</li>
              <li><code className="break-words rounded bg-black/40 px-1 py-0.5">X-RateLimit-Reset</code> — Unix time (seconds) when the window resets</li>
              <li><code className="rounded bg-black/40 px-1 py-0.5">Retry-After</code> — seconds to wait; sent on 429 and quota 402</li>
              <li><code className="rounded bg-black/40 px-1 py-0.5 break-words">X-RateLimit-Daily-Limit</code>, <code className="rounded bg-black/40 px-1 py-0.5 break-words">-Remaining</code>, <code className="rounded bg-black/40 px-1 py-0.5 break-words">-Reset</code> — daily scan allowance on <code>POST /api/v1/audits</code>, mirrored in <code>X-Audit-Quota-*</code></li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Successful and error responses include the standard rate-limit headers. Limits are
              shared across instances when Upstash Redis is configured, with a per-instance
              in-memory fallback otherwise.
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <CheckCircle2 size={16} className="text-emerald-400" />
              CI example
            </h2>
            <CodeBlock>{`SCORE=$(curl -s -X POST ${base}/api/v1/audits \\
  -H "Authorization: Bearer $VEXORA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://example.com"}' \\
  | jq -r '.result.overallScore')

if (( $(echo "$SCORE < 8.0" | bc -l) )); then
  echo "Audit score too low: $SCORE"; exit 1
fi`}</CodeBlock>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
          <h2 className="text-lg font-semibold text-white">Errors</h2>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {ERRORS.map((error) => (
              <li key={error.code} className="flex items-start gap-3 py-2.5">
                <span className="mt-0.5 rounded bg-white/5 px-1.5 py-0.5 text-xs font-bold text-slate-300">
                  {error.code}
                </span>
                <span className="text-sm text-slate-400">{error.meaning}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-6">
          <h2 className="text-base font-semibold text-amber-200">Keep your key safe</h2>
          <p className="mt-2 text-sm leading-relaxed text-amber-200/80">
            Treat API keys like passwords. Store them in your CI secrets manager, never in client-side
            code or a public repository. Revoke a key immediately if it leaks — revocation is instant.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
