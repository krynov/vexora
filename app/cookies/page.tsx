import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Cookie policy",
  description: "The cookies Vexora sets, why they exist, and how to control them.",
  alternates: { canonical: "/cookies" },
};

export default function CookiePolicyPage() {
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

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Cookie policy
        </h1>
        <p className="mt-2 text-sm text-slate-500">Last updated 13 December 2026</p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-400">
          <section>
            <h2 className="text-lg font-semibold text-white">The short version</h2>
            <p className="mt-2">
              Vexora does not use advertising or third-party analytics cookies. The only cookies that
              can appear are strictly functional: a browser session for the interface and the
              authentication cookies managed by Firebase when you sign in.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Cookies we may set</h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>
                <span className="font-medium text-slate-200">Interface preferences and saved
                reports</span> — stored in your browser&apos;s local storage, not as a tracking
                cookie, so the app can remember your session and saved audits.
              </li>
              <li>
                <span className="font-medium text-slate-200">Firebase Authentication</span> — when
                you sign in, Firebase may set cookies or equivalent storage to keep you authenticated.
                These are first-party and required for the account features to work.
              </li>
              <li>
                <span className="font-medium text-slate-200">Security and rate limiting</span> —
                infrastructure providers may use short-lived identifiers to protect the service from
                abuse. They are not used for advertising.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">What we do not use</h2>
            <p className="mt-2">
              No ad networks, no cross-site tracking pixels, no third-party analytics, and no data
              brokers. Because we do not run non-essential cookies, there is no advertising consent
              banner to dismiss.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Controlling cookies</h2>
            <p className="mt-2">
              You can clear or block cookies and local storage in your browser settings at any time.
              Blocking functional storage will sign you out and may stop saved reports from loading,
              but public audits keep working.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">More detail</h2>
            <p className="mt-2">
              For the full picture of what we store and why, read the{" "}
              <Link href="/privacy" className="font-medium text-amber-300 hover:text-amber-200">
                privacy policy
              </Link>
              . Questions can go to the{" "}
              <Link href="/contact" className="font-medium text-amber-300 hover:text-amber-200">
                contact page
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
