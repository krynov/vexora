import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, Check, Code2, Fingerprint, Server, X } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "How Vexora audits websites: live fetches, deterministic scoring, no cached datasets and no random weightings.",
  alternates: { canonical: "/methodology" },
};

const PRINCIPLES = [
  {
    icon: Activity,
    title: "1. Live asset fetching",
    body: "Every audit makes a fresh HTTP request to the page you submit. We read the real response headers, body and redirect chain — never a stale dataset or a third-party cache.",
  },
  {
    icon: Server,
    title: "2. Real infrastructure probes",
    body: "DNS is resolved with the platform resolver and the TLS handshake is inspected directly. Certificate issuer, validity window and chain issues are reported as found.",
  },
  {
    icon: Code2,
    title: "3. Deterministic scoring",
    body: "Each category is scored from its own pass/fail checks. No random weightings, no hidden multipliers. The same site produces the same score for the same response.",
  },
  {
    icon: Fingerprint,
    title: "4. Evidence, then advice",
    body: "A finding is only reported when the live response supports it. Each one ships with the evidence we saw and a concrete patch to resolve it.",
  },
];

const DOES = [
  "Fetches your public page like a browser would",
  "Reads real headers, DNS records and TLS data",
  "Scores every category deterministically",
  "Returns copy-ready diffs and evidence",
];

const DOES_NOT = [
  "Never writes to your site or database",
  "Never stores your saved reports on our servers",
  "Never uses cached or purchased scan datasets",
  "Never charges before checkout is actually live",
];

export default function MethodologyPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content">
        <section className="relative overflow-hidden border-b border-white/5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[-10rem] h-[24rem] w-[42rem] -translate-x-1/2 rounded-full bg-amber-400/[0.08] blur-[110px]"
          />
          <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
                <Fingerprint size={14} />
                Methodology
              </span>
              <h1 className="mt-6 text-balance text-4xl font-black tracking-tight text-white sm:text-5xl">
                Deterministic audits. No guesswork.
              </h1>
              <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-slate-400">
                Vexora is built on one rule: a finding only exists if the live response proves it.
                Here is exactly how a scan works.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="space-y-4">
            {PRINCIPLES.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row sm:items-start"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400">
                  <Icon size={20} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">{title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-emerald-300">
                What we do
              </h2>
              <ul className="mt-4 space-y-2.5">
                {DOES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-300">
                    <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                What we never do
              </h2>
              <ul className="mt-4 space-y-2.5">
                {DOES_NOT.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-300">
                    <X size={16} className="mt-0.5 shrink-0 text-rose-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 rounded-2xl border border-white/10 bg-[#080b11] p-6 sm:p-8">
            <h2 className="text-base font-semibold text-white">How the score is calculated</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">
              Each of the twenty categories contains a fixed set of twenty individual checks — 400
              checks in total. A category score is the share of non-skipped checks that passed,
              scaled to ten. The overall score is a weighted average across categories that could
              run, with security, TLS and accessibility weighted slightly above cosmetic polish.
            </p>
            <div className="mt-5 overflow-hidden rounded-lg border border-white/10 bg-black/40">
              <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-slate-300">
                <code>{`categoryScore = (passed + 0.5 * warnings) / (total - skipped) * 10
overallScore  = sum(categoryScore * weight) / sum(weight)
                  where score >= 0`}</code>
              </pre>
            </div>
            <p className="mt-4 text-xs text-slate-400">
              A category that cannot be evaluated (for example, a TLS probe against a plain HTTP
              host) is marked skipped and excluded from the weighted average rather than penalised.
              Warnings count as half a point so one optional hardening item cannot zero a category.
            </p>
          </div>
        </section>

        <section className="border-t border-white/5 bg-[#080b11] py-16">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Put the method to the test.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              Run a scan and compare it with your server logs — the checks come from real requests.
            </p>
            <Link
              href="/#audit"
              className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
            >
              Run a free audit
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
