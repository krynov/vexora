import Link from "next/link";
import {
  ArrowRight,
  Accessibility,
  Check,
  FileCode2,
  Gauge,
  GitBranch,
  Layers,
  Lock,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { AuditLauncher } from "@/components/audit-launcher";

const STATS = [
  { value: "18", label: "audit categories" },
  { value: "~15s", label: "per live scan" },
  { value: "100%", label: "live checks" },
  { value: "0", label: "cached results" },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Security headers",
    body: "CSP, HSTS, X-Frame-Options, referrer policy and CORS misconfigurations — graded against current best practice.",
  },
  {
    icon: Lock,
    title: "DNS & TLS",
    body: "Real DNS resolution, certificate validity, expiry windows and full redirect chains, straight from the wire.",
  },
  {
    icon: Search,
    title: "SEO & metadata",
    body: "Titles, descriptions, canonicals, robots directives, Open Graph, structured data and sitemap coverage.",
  },
  {
    icon: Gauge,
    title: "Performance",
    body: "TTFB, payload weight, compression, cache headers and render-blocking assets measured on every fetch.",
  },
  {
    icon: Accessibility,
    title: "Accessibility",
    body: "Language attributes, viewport scaling, image alt coverage, heading order and colour-contrast signals.",
  },
  {
    icon: FileCode2,
    title: "Actionable fixes",
    body: "Every finding ships with evidence and the exact diff or CLI command to resolve it. No vague advice.",
  },
];

const STEPS = [
  {
    title: "Paste a URL",
    body: "Drop in any public website. No setup, no SDK, no tracking script to install.",
  },
  {
    title: "We scan it live",
    body: "Vexora fetches the page and probes headers, DNS and TLS in real time — not a stale dataset.",
  },
  {
    title: "Ship the fix",
    body: "Get a prioritised list of issues with copy-ready patches, then re-scan to confirm the win.",
  },
];

const SAMPLE_METRICS = [
  { label: "Security", value: 100, tone: "emerald" },
  { label: "Performance", value: 94, tone: "emerald" },
  { label: "SEO", value: 98, tone: "emerald" },
  { label: "Accessibility", value: 88, tone: "amber" },
];

const PLANS = [
  {
    name: "Community",
    price: "$0",
    cadence: "forever",
    blurb: "For side projects and first launches.",
    features: ["10 audits per month", "All 18 audit categories", "JSON export", "Copy-ready fix diffs"],
    cta: "Start for free",
    href: "/sign-up",
    highlight: false,
  },
  {
    name: "Pro",
    price: "$19",
    cadence: "per month",
    blurb: "For teams shipping to production every week.",
    features: [
      "Unlimited audits",
      "PDF report export",
      "CLI patch generation",
      "Priority scan queue",
      "Shareable report links",
    ],
    cta: "Go Pro",
    href: "/pricing",
    highlight: true,
  },
];

const FAQ = [
  {
    q: "Does Vexora really scan my site live?",
    a: "Yes. Every audit makes a fresh request to your URL and inspects the actual response headers, DNS records and TLS handshake. Nothing is mocked or cached between runs.",
  },
  {
    q: "Will it make changes to my website?",
    a: "Never. Vexora is read-only. It fetches your public page the same way a browser would, then gives you the code to fix issues yourself.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. Paste a URL and you're done. The CLI is optional and only exists to apply generated patches faster.",
  },
  {
    q: "What does it cost?",
    a: "The Community plan is free forever and includes ten audits a month. Pro unlocks unlimited scans, PDF exports and the CLI workflow.",
  },
];

function toneClass(tone: string) {
  return tone === "amber" ? "text-amber-400" : "text-emerald-400";
}

function toneBar(tone: string) {
  return tone === "amber" ? "bg-amber-400" : "bg-emerald-400";
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main>
      {/* HERO */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[-14rem] h-[34rem] w-[54rem] -translate-x-1/2 rounded-full bg-amber-400/[0.09] blur-[120px]"
        />

        <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
              <Sparkles size={14} />
              Live audits in about 15 seconds
            </span>

            <h1 className="mt-6 text-balance text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl">
              Ship sites that pass{" "}
              <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                every check
              </span>
              .
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-balance text-base leading-relaxed text-slate-400 sm:text-lg">
              Vexora audits security, SEO, performance and accessibility against your live site —
              then hands you the exact fix to ship. No guesswork, no stale reports.
            </p>

            <div id="audit" className="mt-9 flex flex-col items-center">
              <AuditLauncher />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-emerald-400" /> No credit card
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-emerald-400" /> Read-only scans
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-emerald-400" /> Results in your browser
              </span>
            </div>
          </div>

          {/* STATS */}
          <div className="mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
            {STATS.map((stat) => (
              <div key={stat.label} className="bg-[#080b11] px-5 py-6 text-center">
                <p className="text-2xl font-bold text-white sm:text-3xl">{stat.value}</p>
                <p className="mt-1 text-xs text-slate-400">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="border-t border-white/5 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              What we check
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              One scan. The whole picture.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-400">
              Eighteen categories, every one backed by a real request to your site. Findings are
              graded, explained and paired with a fix.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-2xl border border-white/10 bg-white/[0.02] p-6 transition-colors hover:border-amber-400/30 hover:bg-white/[0.04]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-colors group-hover:bg-amber-400/15">
                  <Icon size={20} />
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="border-t border-white/5 bg-[#080b11] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
                How it works
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                From URL to patch in three steps.
              </h2>
              <p className="mt-3 max-w-md text-base leading-relaxed text-slate-400">
                No dashboards to learn, no agent to deploy. Vexora does the measuring so you can do
                the shipping.
              </p>
              <Link
                href="/sample-report"
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-400 hover:text-amber-300"
              >
                See a sample report
                <ArrowRight size={16} />
              </Link>
            </div>

            <ol className="relative space-y-4">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="flex gap-4 rounded-2xl border border-white/10 bg-[#07090e] p-5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-sm font-bold text-amber-400">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-white">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-400">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* SAMPLE REPORT */}
      <section className="border-t border-white/5 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div className="order-2 lg:order-1">
              <div className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-6 sm:p-8">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-400">Overall score</p>
                    <p className="mt-1 text-4xl font-black text-white">
                      9.2<span className="text-lg font-medium text-slate-400">/10</span>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Passing
                  </span>
                </div>

                <div className="mt-6 space-y-4">
                  {SAMPLE_METRICS.map((metric) => (
                    <div key={metric.label}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-300">{metric.label}</span>
                        <span className={`font-medium ${toneClass(metric.tone)}`}>
                          {metric.value}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                        <div
                          className={`h-full rounded-full ${toneBar(metric.tone)}`}
                          style={{ width: `${metric.value}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                    Priority fix
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    Add an explicit <code className="text-amber-200">lang</code> attribute and
                    image <code className="text-amber-200">alt</code> text to reach a perfect
                    accessibility score.
                  </p>
                </div>
              </div>
            </div>

            <div className="order-1 lg:order-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
                Real output
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Reports that read like a to-do list.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-slate-400">
                Every category is broken down into individual checks with pass, warn and fail
                states. Priority fixes sit at the top, each with evidence and a copy-ready diff.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  "Graded findings, not raw logs",
                  "Evidence pulled from the live response",
                  "Copy-ready code and CLI patches",
                  "Re-scan to verify the fix",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-300">
                    <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                href="/sample-report"
                className="mt-7 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.06]"
              >
                Open the sample report
                <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* PRICING TEASER */}
      <section id="pricing" className="border-t border-white/5 bg-[#080b11] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              Pricing
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Start free. Upgrade when you ship more.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-slate-400">
              Every plan includes the full audit engine. No per-seat pricing, no hidden fees.
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-2xl border p-7 ${
                  plan.highlight
                    ? "border-amber-400/40 bg-gradient-to-b from-amber-400/[0.08] to-transparent"
                    : "border-white/10 bg-white/[0.02]"
                }`}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 right-6 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0A0E14]">
                    Popular
                  </span>
                )}
                <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                <p className="mt-1 text-sm text-slate-400">{plan.blurb}</p>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-4xl font-black text-white">{plan.price}</span>
                  <span className="text-sm text-slate-400">/ {plan.cadence}</span>
                </div>
                <ul className="mt-6 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-300">
                      <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.href}
                  className={`mt-7 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                    plan.highlight
                      ? "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
                      : "border border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.07]"
                  }`}
                >
                  {plan.cta}
                  <ArrowRight size={15} />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-white/5 py-20 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">FAQ</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Questions, answered.
            </h2>
          </div>

          <div className="mt-10 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.02]">
            {FAQ.map((item) => (
              <details key={item.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-white">
                  {item.q}
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 text-slate-400 transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 pr-8 text-sm leading-relaxed text-slate-400">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section id="contact" className="border-t border-white/5 bg-[#080b11] py-20 sm:py-24">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-amber-400/[0.08] to-transparent px-6 py-14 sm:px-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 h-40 w-96 -translate-x-1/2 rounded-full bg-amber-400/20 blur-[90px]"
            />
            <Radar className="mx-auto text-amber-400" size={30} />
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Find out what your site is hiding.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-slate-400">
              Run one free audit and see the security, SEO and performance gaps that are costing you
              traffic right now.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/#audit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
              >
                Run a free audit
                <ArrowRight size={16} />
              </Link>
              <a
                href="mailto:fahadkhanhereok@gmail.com"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.07]"
              >
                Talk to us
              </a>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Layers size={14} /> 18 categories
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Terminal size={14} /> CLI patches
              </span>
              <span className="inline-flex items-center gap-1.5">
                <GitBranch size={14} /> Free for open source
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap size={14} /> Live results
              </span>
            </div>
          </div>
        </div>
      </section>
      </main>

      <SiteFooter />
    </div>
  );
}
