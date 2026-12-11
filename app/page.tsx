import Link from "next/link";
import { ArrowRight, Check, GitBranch, Layers, Lock, Radar, Terminal, Zap } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { AuditLauncher } from "@/components/audit-launcher";
import { LockedProTools } from "@/components/locked-pro-tools";
import { Reveal } from "@/components/reveal";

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
            <div className="ux-enter mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
                Live audits in about 15 seconds
              </span>

              <h1 className="mt-6 text-balance text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl">
                Ship sites that pass{" "}
                <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                  every check
                </span>
                .
              </h1>

              <p className="mx-auto mt-5 max-w-xl text-balance text-base leading-relaxed text-slate-400 sm:text-lg">
                Live security, SEO and performance audits — plus the exact fix to ship.
              </p>

              <div id="audit" className="mt-9 flex flex-col items-center">
                <AuditLauncher />
              </div>
            </div>
          </div>
        </section>

        {/* LOCKED PRO CONTROLS */}
        <section className="border-t border-white/5 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-slate-300">
                  <Lock size={13} className="text-amber-400" />
                  Advanced controls — locked
                </span>
                <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Competitor VS Battle is live. Crawling and scheduling are locked.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Verified accounts can put their site against one competitor right now. Full-site
                  crawl, scheduled audits and advanced scan options stay locked until Pro launches —
                  locked controls never start a scan, navigate or charge.
                </p>
              </div>
              <div className="mt-7">
                <LockedProTools compact />
              </div>
            </Reveal>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how" className="border-t border-white/5 bg-[#080b11] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
              <Reveal>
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
              </Reveal>

              {/* Swipeable on small screens, stacked on desktop. */}
              <ol className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 md:mx-0 md:flex-col md:space-y-4 md:overflow-visible md:px-0">
                {STEPS.map((step, index) => (
                  <li
                    key={step.title}
                    className="ux-lift w-[82%] shrink-0 snap-center rounded-2xl border border-white/10 bg-[#07090e] p-5 hover:border-white/20 sm:w-[64%] md:w-auto"
                  >
                    <div className="flex gap-4">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 text-sm font-bold text-amber-400">
                        {index + 1}
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{step.title}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-slate-400">{step.body}</p>
                      </div>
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
              <Reveal className="order-2 lg:order-1">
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
              </Reveal>

              <Reveal className="order-1 lg:order-2">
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
              </Reveal>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section id="contact" className="border-t border-white/5 bg-[#080b11] py-20 sm:py-24">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
            <Reveal>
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
                  Five free audits a day. Real findings, ready-to-ship fixes.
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
                    <Layers size={14} /> 18 categories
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
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
