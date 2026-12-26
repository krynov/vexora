import Link from "next/link";
import { preload } from "react-dom";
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
  Terminal,
  Zap,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { AuditLauncher } from "@/components/audit-launcher";
import { CompetitorCta } from "@/components/competitor-cta";
import { CompetitorShowcase } from "@/components/competitor-showcase";
import { PlanTools } from "@/components/plan-tools";
import { getCheckoutLinks, PLANS } from "@/lib/plans/config";

const STATS = [
  { value: "20", label: "check categories" },
  { value: "~15s", label: "per scan" },
  { value: "PDF", label: "export included" },
  { value: "0", label: "cached results" },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Security headers",
    body: "CSP, HSTS, frame and referrer policies graded against current best practice.",
  },
  {
    icon: Lock,
    title: "DNS & TLS",
    body: "Real DNS, certificate validity and redirect chains, straight from the wire.",
  },
  {
    icon: Search,
    title: "SEO & metadata",
    body: "Titles, descriptions, canonicals, robots.txt and structured data.",
  },
  {
    icon: Gauge,
    title: "Performance",
    body: "Response time, page weight, compression and render-blocking assets.",
  },
  {
    icon: Accessibility,
    title: "Accessibility",
    body: "Language, viewport, alt coverage and heading structure.",
  },
  {
    icon: FileCode2,
    title: "Actionable fixes",
    body: "Every finding includes evidence and a copy-ready patch.",
  },
];

const STEPS = [
  {
    title: "Paste a URL",
    body: "Any public website. No setup or tracking script.",
  },
  {
    title: "We scan it live",
    body: "Fresh headers, DNS and TLS — no stale dataset.",
  },
  {
    title: "Ship the fix",
    body: "Prioritised issues, copy-ready patches, then re-scan.",
  },
];

const SAMPLE_METRICS = [
  { label: "Security", value: 100, tone: "emerald" },
  { label: "Performance", value: 94, tone: "emerald" },
  { label: "SEO", value: 98, tone: "emerald" },
  { label: "Accessibility", value: 88, tone: "amber" },
];

const GROWTH_CHECKOUT = getCheckoutLinks("growth");
const PRO_CHECKOUT = getCheckoutLinks("pro");

const FAQ = [
  {
    q: "Does Vexora really scan my site live?",
    a: "Yes. Every audit fetches your URL and inspects real headers, DNS and TLS. Nothing is mocked.",
  },
  {
    q: "Will it change my website?",
    a: "Never. Scans are read-only; you apply the fixes yourself.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. Paste a URL — exports work straight from the browser.",
  },
  {
    q: "What does it cost?",
    a: "Free is $0 with 2 audits per day, Standard is $5/month with 5 audits per day, and Pro is $15/month with 8 audits per day. Each payment gives 30 days of access and paid plans downgrade automatically at expiry. Daily limits reset at 00:00 UTC and are enforced server-side per account across web audits and the Developer API.",
  },
];

function toneClass(tone: string) {
  return tone === "amber" ? "text-amber-400" : "text-emerald-400";
}

function toneBar(tone: string) {
  return tone === "amber" ? "bg-amber-400" : "bg-emerald-400";
}

export default function HomePage() {
  // Fetch the hero artwork before the parser reaches the hero so it paints
  // with the first screen instead of trickling in afterwards.
  preload("/hero-autumn.jpg", { as: "image", fetchPriority: "high" });

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content">
      {/* HERO */}
      <section className="relative -mt-[calc(4rem+1px)] overflow-hidden">
        <div aria-hidden="true" className="hero-forest" />
        <div aria-hidden="true" className="hero-forest-veil" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[-14rem] h-[34rem] w-[54rem] -translate-x-1/2 rounded-full bg-amber-400/[0.09] blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-24 h-64 w-64 rounded-full bg-orange-500/[0.06] blur-[90px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 top-48 h-56 w-56 rounded-full bg-emerald-400/[0.05] blur-[90px]"
        />

        <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-32 sm:px-6 sm:pt-40 lg:px-8">
          <div className="hero-copy mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
              <span aria-hidden="true" className="ux-eq">
                <span />
                <span />
                <span />
              </span>
              Live audits in about 15 seconds
            </span>

            <h1 className="mt-6 text-balance text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl">
              Ship sites that pass{" "}
              <span className="ux-gradient-text">
                every check
              </span>
              .
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-balance text-base leading-relaxed text-slate-400 sm:text-lg">
              Live security, SEO and performance audits — plus the exact fix to ship.
            </p>

            <div id="audit" className="mt-9 flex flex-col items-center">
              <AuditLauncher />
              <CompetitorCta />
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
            <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-400">
              400 checks across 20 categories, each backed by a real request. Graded, explained,
              and paired with a fix.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="ux-lift group rounded-2xl border border-white/10 bg-white/[0.02] p-6 hover:border-amber-400/30 hover:bg-white/[0.04]"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-all duration-200 group-hover:scale-105 group-hover:bg-amber-400/15">
                  <Icon size={20} />
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMPETITOR SHOWCASE */}
      <CompetitorShowcase />

      {/* PLAN TOOLS */}
      <section className="border-t border-white/5 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-slate-300">
              <Lock size={13} className="text-amber-400" />
              More on Standard &amp; Pro
            </span>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Built for teams shipping more sites, more often.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Every plan runs the full audit engine. Paid plans add more daily scans, Developer
              API access, competitor battles, priority queues and — on Pro — bulk audits with CSV
              export. Every payment gives 30 days of access and downgrades to Free automatically
              at expiry.
            </p>
          </div>
          <div className="mt-7">
            <PlanTools />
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
                No dashboards to learn. We measure; you ship.
              </p>
              <Link
                href="/sample-report"
                className="ux-underline group mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-400 hover:text-amber-300"
              >
                See a sample report
                <ArrowRight size={16} className="ux-arrow" />
              </Link>
            </div>

            <ol className="relative space-y-4">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="ux-lift flex gap-4 rounded-2xl border border-white/10 bg-[#07090e] p-5 hover:border-white/20"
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
                Pass, warn and fail checks — with priority fixes on top, evidence included.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  "Graded findings, not raw logs",
                  "Evidence from the live response",
                  "Copy-ready code patches",
                  "Export as PDF, JSON or Markdown",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-300">
                    <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                href="/sample-report"
                className="ux-press group mt-7 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.06]"
              >
                Open the sample report
                <ArrowRight size={16} className="ux-arrow" />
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
              Same engine on every plan. Free forever, Standard at $5/mo, Pro at $15/mo.
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-6xl items-stretch gap-5 md:grid-cols-3">
            {PLANS.map((plan) => {
              const highlight = plan.popular;
              const paid = plan.id !== "free";
              const checkout =
                plan.id === "growth"
                  ? GROWTH_CHECKOUT
                  : plan.id === "pro"
                    ? PRO_CHECKOUT
                    : null;
              const href = paid && checkout ? checkout.primaryHref : "/sign-up";
              const external = Boolean(paid && checkout?.primaryExternal);
              return (
                <div
                  key={plan.id}
                  className={`relative flex min-w-0 flex-col rounded-2xl border p-7 ${
                    highlight
                      ? "border-amber-400/40 bg-gradient-to-b from-amber-400/[0.08] to-transparent"
                      : "border-white/10 bg-white/[0.02] hover:border-white/20"
                  }`}
                >
                  {highlight && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0A0E14]">
                      Most popular
                    </span>
                  )}
                  <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-400">{plan.tagline}</p>
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-4xl font-black text-white">{plan.priceLabel}</span>
                    <span className="text-sm text-slate-400">
                      {plan.id === "free" ? plan.cadence : `${plan.cadence} · 30 days`}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium text-amber-200/80">
                    {plan.auditsPerDay} audits per day
                    {paid ? ` · API ${plan.apiRequestsPerMinute} req/min` : ""}
                  </p>
                  <ul className="mt-6 flex-1 space-y-2.5">
                    {plan.features.slice(0, 5).map((feature) => (
                      <li key={feature} className="flex min-w-0 items-start gap-2.5 text-sm text-slate-300">
                        <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                        <span className="min-w-0 break-words">{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={href}
                    {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
                    className={`ux-press group mt-7 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold ${
                      highlight
                        ? "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
                        : "border border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.07]"
                    }`}
                  >
                    {paid ? "Upgrade now" : "Start free"}
                    <ArrowRight size={15} className="ux-arrow" />
                  </Link>
                </div>
              );
            })}
          </div>

          <p className="mt-8 text-center text-sm text-slate-400">
            Local / PK transfers and other manual arrangements are handled through{" "}
            <Link href="/contact?topic=upgrade&plan=growth&method=local" className="text-amber-300 hover:text-amber-200">
              contact
            </Link>
            .{" "}
            <Link href="/pricing" className="font-medium text-amber-300 hover:text-amber-200">
              Compare all plans
            </Link>
            .
          </p>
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
              <details key={item.q} className="group px-6 py-5 transition-colors hover:bg-white/[0.015]">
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
              Two free audits every day — 5 a day on Standard, 8 a day on Pro. Real findings,
              ready-to-ship fixes.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/#audit"
                className="ux-press group inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                Run a free audit
                <ArrowRight size={16} className="ux-arrow" />
              </Link>
              <Link
                href="/contact"
                className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.07]"
              >
                Contact support
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Layers size={14} /> 20 categories · 400 checks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Terminal size={14} /> Copy-ready patches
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
