import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Security",
  description:
    "How Vexora protects the audit service: SSRF guards, rate limiting, security headers and a clear account-security posture.",
  alternates: { canonical: "/security" },
};

const SECTIONS = [
  {
    title: "Audit target validation (SSRF protection)",
    body: "Every submitted URL is resolved first and rejected if it points at localhost, cloud metadata endpoints, private IPv4 ranges, link-local addresses or internal-only hostnames. Only public http and https targets are fetched.",
  },
  {
    title: "Abuse and rate limiting",
    body: "Every audit requires a signed-in account with a verified email. Daily allowances are enforced server-side per account and reset at 00:00 UTC: Free allows 2 audits/day, Standard 5/day and Pro 8/day, shared across web audits, battles and the Developer API. Developer API bursts are limited per key to 10/30/60 requests per minute by plan, with a 30 requests per minute per-IP fallback. With Upstash Redis configured counters are shared across all serverless instances; without it a per-instance fallback applies.",
  },
  {
    title: "Injection and SQL safety",
    body: "Vexora does not run raw SQL. Audit reports are typed data structures, user input is validated before use, and nothing is concatenated into a query. If a hosted auth provider is connected later, its SDK handles the session exchange.",
  },
  {
    title: "Account security posture",
    body: "Sign-in is handled by Firebase Authentication. The audit API does not trust the browser session: it verifies the signed ID token's signature, issuer, audience, expiry and email_verified claim on every request. Unverified accounts receive 403 until they confirm their email.",
  },
  {
    title: "Response security headers",
    body: "This site sends HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy and Permissions-Policy on every response. The audit engine reports the same headers for the sites you scan.",
  },
  {
    title: "Data retention",
    body: "Audit results are processed in memory to build the report. Saved reports sync to your signed-in account through Firestore, with a browser cache that can be cleared at any time from Settings or the Saved reports page. We do not sell or share audit data.",
  },
];

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <span className="mt-8 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <LockKeyhole size={13} />
          Security posture
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Security, without the hand-waving.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-400">
          Vexora scans other people&apos;s websites, so the scanner itself has to be careful. Here is
          exactly what is in place today — and what is deliberately still a preview.
        </p>

        <div className="mt-10 space-y-8">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold text-white">{section.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{section.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-12 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-5">
          <h2 className="text-sm font-semibold text-amber-200">Reporting a vulnerability</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Found something?{" "}
            <Link href="/contact" className="font-medium text-amber-300 hover:text-amber-200">
              Report it privately
            </Link>{" "}
            with steps to reproduce. Please don&apos;t test against sites you don&apos;t own.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
