import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, X, ShieldCheck } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { LockedProTools } from "@/components/locked-pro-tools";
import { proWaitlistHref } from "@/lib/site";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Simple, transparent pricing for Vexora. Start free with fair-use scans. Pro is a waitlist until billing opens.",
  alternates: { canonical: "/pricing" },
};

const PLANS = [
  {
    name: "Community",
    price: "$0",
    cadence: "forever",
    blurb: "Everything you need to fix your first site.",
    features: [
      "5 audits per verified account / 24h",
      "All 18 live checks",
      "Priority fixes with diffs",
      "PDF, JSON & Markdown export",
      "Saved reports synced to your account",
      "Community support",
    ],
    missing: [],
    cta: "Start for free",
    href: "/sign-up",
    highlight: false,
  },
  {
    name: "Pro",
    price: "$19",
    cadence: "at launch",
    blurb: "For teams auditing every release.",
    features: [
      "Everything in Community",
      "Unlimited audits",
      "Priority scan queue",
      "Shareable report links",
      "Team seats",
      "Priority support",
    ],
    missing: [],
    cta: "Join the waitlist",
    href: proWaitlistHref,
    highlight: true,
  },
];

const COMPARISON = [
  { feature: "Live security, DNS & TLS checks", community: true, pro: true },
  { feature: "SEO, performance & accessibility", community: true, pro: true },
  { feature: "Copy-ready fix diffs", community: true, pro: true },
  { feature: "Competitor VS Battle", community: "1 competitor", pro: "Multi-site comparisons" },
  { feature: "Public report links & score badges", community: true, pro: true },
  { feature: "PDF, JSON & Markdown export", community: true, pro: true },
  { feature: "Saved reports (synced to your account)", community: true, pro: true },
  { feature: "Free scan limits", community: "5 / 24h per account", pro: "Unlimited" },
  { feature: "Priority scan queue", community: false, pro: true },
  { feature: "Shareable report links", community: true, pro: true },
  { feature: "Team seats", community: false, pro: true },
];

const FAQ = [
  {
    q: "Is the free plan really free?",
    a: "Yes. Community is free forever and includes the full audit engine, limited to 5 audits per verified account every rolling 24 hours. Sign-in and email verification are required. No card required.",
  },
  {
    q: "Can I buy Pro today?",
    a: "Not yet. Checkout is not live, so the Pro button joins a waitlist instead of taking a payment. You'll be able to subscribe and cancel monthly once billing opens.",
  },
  {
    q: "Do you offer team or open-source pricing?",
    a: "Open-source projects get Pro free at launch, and teams of five or more get custom pricing. Get in touch and we'll sort it out.",
  },
];

function Cell({ value }: { value: boolean | string }) {
  if (typeof value === "string") {
    return <span className="text-sm text-slate-300">{value}</span>;
  }
  return value ? (
    <Check size={17} className="mx-auto text-emerald-400" />
  ) : (
    <X size={17} className="mx-auto text-slate-500" />
  );
}

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main>
        <section className="relative overflow-hidden border-b border-white/5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[-10rem] h-[24rem] w-[40rem] -translate-x-1/2 rounded-full bg-amber-400/[0.08] blur-[110px]"
          />
          <div className="relative mx-auto max-w-7xl px-4 py-20 text-center sm:px-6 sm:py-24 lg:px-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
              <ShieldCheck size={14} />
              Simple, transparent pricing
            </span>
            <h1 className="mt-6 text-balance text-4xl font-black tracking-tight text-white sm:text-5xl">
              Pay for the scans you ship.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-balance text-base leading-relaxed text-slate-400">
              Every plan runs the same audit engine. No per-seat pricing, no hidden fees, no
              surprises on the invoice.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-5 md:grid-cols-2">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`ux-lift relative flex flex-col rounded-2xl border p-7 sm:p-8 ${
                  plan.highlight
                    ? "border-amber-400/40 bg-gradient-to-b from-amber-400/[0.09] to-transparent"
                    : "border-white/10 bg-white/[0.02] hover:border-white/20"
                }`}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 right-7 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0A0E14]">
                    Waitlist
                  </span>
                )}
                <h2 className="text-lg font-semibold text-white">{plan.name}</h2>
                <p className="mt-1 text-sm text-slate-400">{plan.blurb}</p>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-4xl font-black text-white">{plan.price}</span>
                  <span className="text-sm text-slate-400">/ {plan.cadence}</span>
                </div>

                <ul className="mt-6 flex-1 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-300">
                      <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                      {feature}
                    </li>
                  ))}
                  {plan.missing.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-slate-400">
                      <X size={16} className="mt-0.5 shrink-0" />
                      {feature}
                    </li>
                  ))}
                </ul>

                <Link
                  href={plan.href}
                  className={`ux-press group mt-7 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold ${
                    plan.highlight
                      ? "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
                      : "border border-white/10 bg-white/[0.03] text-white hover:bg-white/[0.07]"
                  }`}
                >
                  {plan.cta}
                  <ArrowRight size={15} className="ux-arrow" />
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-xs text-slate-400">
            Prices in USD. Nothing is charged today — Pro opens as a paid plan at launch.
            Open-source projects get Pro free.
          </p>
        </section>

        <section className="border-t border-white/5 bg-[#080b11] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Compare plans
            </h2>
            <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr className="bg-white/[0.03]">
                    <th className="px-5 py-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Feature
                    </th>
                    <th className="w-32 px-5 py-4 text-center text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Community
                    </th>
                    <th className="w-32 px-5 py-4 text-center text-xs font-semibold uppercase tracking-wider text-amber-400">
                      Pro
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON.map((row) => (
                    <tr key={row.feature} className="border-t border-white/5">
                      <td className="px-5 py-3.5 text-sm text-slate-300">{row.feature}</td>
                      <td className="px-5 py-3.5 text-center">
                        <Cell value={row.community} />
                      </td>
                      <td className="bg-amber-400/[0.03] px-5 py-3.5 text-center">
                        <Cell value={row.pro} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="border-t border-white/5 py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Pro controls are visible, locked and inert
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              These are the features planned for Pro. Until billing and entitlements are wired,
              every control is disabled: hover or click shows a lock message and starts nothing.
            </p>
            <div className="mt-8">
              <LockedProTools />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Pricing questions
          </h2>
          <div className="mt-6 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.02]">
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
        </section>

        <section className="border-t border-white/5 bg-[#080b11] py-16">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Try it before you pay a cent.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              Run a free audit now. Upgrade only when you need unlimited scans and exports.
            </p>
            <Link
              href="/#audit"
              className="ux-press group mt-6 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
            >
              Run a free audit
              <ArrowRight size={16} className="ux-arrow" />
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
