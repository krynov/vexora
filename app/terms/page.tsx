import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Terms",
  description: "The rules for using Vexora's live website audit service.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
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

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-white sm:text-4xl">Terms of use</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated 26 December 2026</p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-400">
          <section>
            <h2 className="text-lg font-semibold text-white">What the service does</h2>
            <p className="mt-2">
              Vexora performs read-only, live checks against a public website and returns a report
              with findings and suggested fixes. It never writes to, logs into, or changes the target
              site.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Acceptable use</h2>
            <p className="mt-2">
              Only scan sites you own or have permission to test. Do not use Vexora to probe internal
              networks, bypass access controls, overload a target, or resell the service as your own.
              Audits require a signed-in account with a verified email. Daily allowances reset at
              00:00 UTC and are enforced server-side per account: Free includes 2 audits/day,
              Standard 5/day and Pro 8/day, shared across web audits and the Developer API. Automated
              abuse is blocked.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Reports are guidance, not a guarantee</h2>
            <p className="mt-2">
              Checks are heuristic and reflect the response seen at scan time. A passing score does
              not certify a site as secure, and a failing score does not prove it is exploitable.
              Always validate changes in your own environment.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Accounts and billing</h2>
            <p className="mt-2">
              Sign-in uses Firebase Authentication, and audits are available only after your email
              is verified. Free is $0 with 2 audits/day. Standard is $5/month with 5 audits/day, and
              Pro is $15/month with 8 audits/day; each payment gives 30 days of access and paid
              plans downgrade to Free automatically at expiry. Global checkout and optional crypto
              checkout are available on the pricing page, and local / PK transfers can be arranged
              through contact. Paid plans are activated on the account after payment is confirmed
              and are never auto-renewed without a new payment.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Availability and liability</h2>
            <p className="mt-2">
              The service is provided as-is while in beta, without warranties. To the extent allowed
              by law, Vexora is not liable for decisions made from a report or for downtime of the
              audit service.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Contact</h2>
            <p className="mt-2">
              Questions about these terms?{" "}
              <Link href="/contact" className="font-medium text-amber-300 hover:text-amber-200">
                Get in touch
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
