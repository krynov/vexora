import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "About",
  description:
    "Why Vexora exists, how the audits are produced, and the principles behind the checks.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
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

        <h1 className="mt-8 text-3xl font-bold tracking-tight text-white sm:text-4xl">About Vexora</h1>
        <p className="mt-2 text-sm text-slate-500">Live audits, not estimates</p>

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-slate-400">
          <section>
            <h2 className="text-lg font-semibold text-white">Why we built it</h2>
            <p className="mt-2">
              Most “website score” tools grade a cached snapshot or a sample of a page. Vexora was
              built around a simple rule: every result must come from a real request to the site you
              entered — real response headers, a live TLS handshake, DNS lookups, the served HTML and
              link probes. If a signal cannot be observed honestly, we say so and skip it instead of
              inventing a number.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">How an audit works</h2>
            <p className="mt-2">
              When you submit a URL, the server fetches the page, records the response, and runs a
              fixed catalog of 400 checks across 20 categories. Each check returns a pass, a warning,
              a failure, or a skip with the reason. The score is a weighted average over the checks
              that actually applied, so a page without images or without mail is not punished for
              features it never claimed to have.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">What we will never do</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Publish a feed of the sites people audit.</li>
              <li>Inject tracking or advertising scripts into the product.</li>
              <li>Sell findings or report contents to third parties.</li>
              <li>Show a passing grade for a check we did not actually run.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Who it is for</h2>
            <p className="mt-2">
              Developers and teams who want a second pair of eyes before a launch, and who want the
              exact header, record or markup change to ship rather than a vague “improve security”
              suggestion. Every finding comes with an explanation and, where possible, a ready fix.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-white">Contact</h2>
            <p className="mt-2">
              Questions, corrections or a check you want added?{" "}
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
