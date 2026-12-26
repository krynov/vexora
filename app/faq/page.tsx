import type { Metadata } from "next";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "How Vexora audits work: live checks, scoring, free limits, data handling and what each category covers.",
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
    a: "Free is $0 forever: sign in, verify your email, and run 2 audits per UTC day. Standard is $5/month for 5 audits/day and Developer API access at 30 requests/minute; Pro is $15/month for 8 audits/day, bulk audits, CSV export and 60 requests/minute. Each payment gives 30 days of access and paid plans downgrade automatically at expiry. Daily limits are enforced server-side per account and shared across web audits and the API.",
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
      <main id="main-content" className="px-4 py-16 text-[#E7E9EE] sm:px-6">
        <div className="mx-auto max-w-3xl">
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">FAQ</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">
              Questions, answered.
            </h1>
          </div>

          <div className="space-y-4">
            {FAQ_DATA.map((item) => (
              <details
                key={item.q}
                className="group rounded-xl border border-white/10 bg-white/[0.02] px-6 py-5 transition-colors hover:bg-white/[0.03]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-white [&::-webkit-details-marker]:hidden">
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
      </main>
      <SiteFooter />
    </div>
  );
}
