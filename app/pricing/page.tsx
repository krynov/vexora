"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { ShieldCheck } from "lucide-react";

const COMMUNITY_PLAN = {
  name: "Community",
  price: "$0",
  cadence: "forever",
  blurb: "For side projects and first launches.",
  features: [
    "5 free audits, then a 24h cooldown",
    "400 live checks across 20 categories",
    "PDF, JSON & Markdown export",
    "Saved reports synced to your account",
  ],
  cta: "Start for free",
  href: "/sign-up",
};

const PRO_PLAN = {
  name: "Pro",
  price: "$19",
  cadence: "at launch",
  blurb: "For teams auditing every release.",
  features: [
    "Unlimited audits",
    "Priority scan queue",
    "Shareable report links",
    "Team seats",
  ],
  cta: "Join the waitlist",
  href: "/waitlist",
};

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 px-4 py-12 text-[#E7E9EE] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">Pricing</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">
            Start free. Upgrade when you ship more.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-400">
            Same engine on every plan. Pro opens at launch.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
          {[
            COMMUNITY_PLAN,
            PRO_PLAN,
          ].map((plan) => (
            <div
              key={plan.name}
              className="ux-lift relative rounded-2xl border p-7">
                <span className="absolute -top-3 right-6 rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0A0E14]">
                  Waitlist
                </span>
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
                  className="ux-press group mt-7 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold bg-amber-400 text-[#0A0E14] hover:bg-amber-300">
                  {plan.cta}
                  <ArrowRight size={15} className="ux-arrow" />
                </Link>
              </div>
          ))}
        </div>
      </div>
    </main>
  );
}
