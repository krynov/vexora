import type { Metadata } from "next";
import Link from "next/link";
import {
  Accessibility,
  ArrowRight,
  Check,
  FileCode2,
  Gauge,
  Radar,
  Search,
  ShieldCheck,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Every audit category Vexora checks live: security headers, DNS and TLS, SEO metadata, performance, accessibility and copy-ready fixes.",
  alternates: { canonical: "/features" },
};

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Security architecture",
    body:
      "Deep checks for CSP, HSTS, X-Frame-Options, referrer policy, permissions policy and common CORS misconfigurations.",
    points: ["Content-Security-Policy", "Strict-Transport-Security", "Frame & MIME protections"],
  },
  {
    icon: Search,
    title: "SEO & metadata",
    body:
      "Makes sure search engines and social platforms can read, index and preview every page correctly.",
    points: ["Title & meta description", "Canonicals & robots", "Open Graph & structured data"],
  },
  {
    icon: Gauge,
    title: "Speed & performance",
    body:
      "Measures what actually affects load time on a real request, not a synthetic lab score.",
    points: ["Time to first byte", "Compression & caching", "Render-blocking assets"],
  },
  {
    icon: Accessibility,
    title: "UX & accessibility",
    body:
      "Catches the structural issues that lock real users out and hurt your search ranking.",
    points: ["Language & viewport", "Image alt coverage", "Heading order & contrast"],
  },
  {
    icon: ShieldCheck,
    title: "DNS & TLS verification",
    body:
      "Resolves DNS live and inspects the certificate chain, expiry window and redirect behaviour from the wire.",
    points: ["Certificate validity", "Expiry warnings", "Redirect chains"],
  },
  {
    icon: FileCode2,
    title: "Actionable fixes",
    body:
      "Every finding comes with evidence and a concrete patch — a diff, a header, or a config snippet.",
    points: ["Copy-ready diffs", "Evidence for every finding", "Re-scan to verify"],
  },
];

const CHECKS = [
  "HTTPS redirect from HTTP",
  "Certificate expiry under 30 days",
  "Missing or weak CSP",
  "HSTS preload readiness",
  "X-Content-Type-Options",
  "Canonical tag presence",
  "Meta description length",
  "Open Graph image",
  "Structured data validity",
  "XML sitemap reachable",
  "Robots.txt directives",
  "Compression enabled",
  "Cache-Control policy",
  "Image alt coverage",
  "Document language",
  "Viewport scaling",
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content">
        <section className="relative overflow-hidden border-b border-white/5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-[-10rem] h-[24rem] w-[42rem] -translate-x-1/2 rounded-full bg-amber-400/[0.08] blur-[110px]"
          />
          <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
                <Radar size={14} />
                What Vexora checks
              </span>
              <h1 className="mt-6 text-balance text-4xl font-black tracking-tight text-white sm:text-5xl">
                The whole surface area, in one scan.
              </h1>
              <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-slate-400">
                Most audits stop at a score. Vexora grades twenty categories with 400 live checks, explains every finding
                with live evidence, and gives you the exact change to ship.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/#audit"
                  className="ux-press group inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
                >
                  Run a free audit
                  <ArrowRight size={16} className="ux-arrow" />
                </Link>
                <Link
                  href="/methodology"
                  className="ux-press inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.07]"
                >
                  Read the methodology
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, points }) => (
              <div
                key={title}
                className="ux-lift group rounded-2xl border border-white/10 bg-white/[0.02] p-6 hover:border-amber-400/30 hover:bg-white/[0.04] transition-all duration-300 group-hover:scale-105"
                style={{ touchAction: "pan-y pinch-zoom" }}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-transform duration-200 group-hover:scale-105">
                  <Icon size={20} />
                </div>
                <h2 className="mt-4 text-base font-semibold text-white">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
                <ul className="mt-4 space-y-2">
                  {points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-xs text-slate-400">
                      <Check size={14} className="mt-0.5 shrink-0 text-emerald-400" />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-white/5 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-slate-300">
              <ShieldCheck size={13} className="text-emerald-400" /> Advanced controls
            </span>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Battles and advanced controls, by plan.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Every plan includes the full read-only audit engine. Competitor head-to-head
                battles and priority report generation are included on Standard and Pro. Pro adds
                bulk audits (up to 20 client URLs), CSV export for client reporting and
                highest-priority queueing. Controls that aren&apos;t part of your plan never start
                a scan, navigate or charge anything.
              </p>
            </div>
            <div className="mt-8 text-center text-sm leading-relaxed text-slate-400">
              Daily allowances reset at 00:00 UTC and are shared across web audits, battles and
              the Developer API: Free 2/day, Standard 5/day, Pro 8/day.{" "}
              <Link href="/pricing" className="font-medium text-amber-300 hover:text-amber-200">
                Compare plans
              </Link>
              .
            </div>
          </div>
        </section>

        <section className="border-t border-white/5 bg-[#080b11] py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                A sample of the checks that run
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-slate-400">
                Each one is evaluated against the live response — pass, warn or fail.
              </p>
            </div>
            <div className="mt-8 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {CHECKS.map((check) => (
                <div
                  key={check}
                  className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2.5 text-xs text-slate-300"
                >
                  <Check size={14} className="shrink-0 text-emerald-400" />
                  {check}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            See it on your own site.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
            Paste a URL and get the full breakdown in about fifteen seconds.
          </p>
          <Link
            href="/#audit"
            className="ux-press group mt-6 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
          >
            Run a free audit
            <ArrowRight size={16} className="ux-arrow" />
          </Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}