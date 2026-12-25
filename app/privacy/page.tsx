import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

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
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-white sm:text-4xl">Privacy</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated 26 December 2026</p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-400">
          <section>
            <h2 className="text-lg font-semibold text-white">What we collect</h2>
            <p className="mt-2">
              A public URL you submit for an audit, and the technical response needed to build the
              report. If you create an account, we store your email address and optional display
              name so you can sign in. We do not ask for a postal address or payment details to run
              a free audit.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">What stays in your browser</h2>
            <p className="mt-2">
              Your UI session and a cache of saved reports live in this browser. When you sign in,
              Firebase Authentication handles your email sign-in and saved reports are mirrored to
              Cloud Firestore under your user ID so they appear on your other devices. Settings lets
              you export or delete this data at any time.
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
              Each account stores its current plan, plan expiry and billing source in Cloud
              Firestore so entitlements can be enforced server-side. Paid checkout and crypto
              rails are processed by third-party payment providers; local / PK transfers are
              arranged and recorded manually by our team. We do not store full card details on our
              servers. Contact details you send through the contact form are used only to reply
              about your request or upgrade.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Third parties</h2>
            <p className="mt-2">
              The site is hosted on Vercel. Google Firebase provides authentication and Cloud
              Firestore storage for accounts, plans and saved reports. Lemon Squeezy and any
              configured crypto checkout provider process payments, and Upstash Redis may process
              rate-limit counters when configured. We do not include advertising trackers or
              third-party analytics scripts in the product.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Contact</h2>
            <p className="mt-2">
              Privacy questions?{" "}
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
