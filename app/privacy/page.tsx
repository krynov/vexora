import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { supportEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "What Vexora stores, what stays in your browser, and how audit data is handled.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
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

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-white sm:text-4xl">Privacy</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated 7 December 2026</p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-400">
          <section>
            <h2 className="text-lg font-semibold text-white">What we collect</h2>
            <p className="mt-2">
              A public URL you submit for an audit, and the technical response needed to build the
              report. We do not ask for a name, address, or payment details to run a free audit.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">What stays in your browser</h2>
            <p className="mt-2">
              The preview sign-in session and any reports you save are kept in this browser&apos;s
              local storage. They are not uploaded to a Vexora account database today. Clearing site
              data removes them, and the Saved reports page lets you delete them individually.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Audit data</h2>
            <p className="mt-2">
              Audit results are generated in memory for the request. We do not publish a feed of
              scanned sites, sell findings, or share report contents with advertisers. Infrastructure
              providers may process standard request logs (IP address, timestamp, user agent) to keep
              the service online and enforce rate limits.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Accounts and payments</h2>
            <p className="mt-2">
              Paid billing is not active. Pricing shows a waitlist until checkout is configured. If
              you join the waitlist by email, we use your address only to reply about access.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Third parties</h2>
            <p className="mt-2">
              The site is hosted on Vercel and may use a Redis provider for rate limiting when
              configured. We do not include advertising trackers or third-party analytics scripts in
              the product.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Contact</h2>
            <p className="mt-2">
              Privacy questions: {" "}
              <a href={`mailto:${supportEmail}`} className="font-medium text-amber-300 hover:text-amber-200">
                {supportEmail}
              </a>
              .
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
