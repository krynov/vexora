import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "Frequently asked questions about Vexora: live scanning, safety, exports, costs and the free plan quota.",
  alternates: { canonical: "/faq" },
};

const FAQ_DATA = [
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
    a: "Community is free forever: sign in, verify your email, and run 5 audits per rolling 24 hours. The quota is enforced server-side per account. Pro is a waitlist until billing opens.",
  },
  {
    q: "How accurate are the scores?",
    a: "Scores are based on live read-only checks at scan time. They are guidance, not a guarantee.",
  },
];

export default function FaqPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <div className="mt-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">FAQ</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Questions, answered.
          </h1>
        </div>

        <div className="mt-10 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.02]">
          {FAQ_DATA.map((item) => (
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
      </main>
      <SiteFooter />
    </div>
  );
}
