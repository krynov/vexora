"use client";

/**
 * Vexora — marketing homepage
 *
 * Font setup (do this once in app/layout.tsx, not here):
 *   import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
 *   const plexSans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400","500","600","700"], variable: "--font-sans" });
 *   const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400","500"], variable: "--font-mono" });
 *   // then on <body className={`${plexSans.variable} ${plexMono.variable}`}>
 * This file falls back to system fonts if that's not wired up yet, so it still renders correctly either way.
 */

import { useState } from "react";
import Link from "next/link";
import {
  Menu,
  X,
  Search,
  ArrowRight,
  Mail,
  MapPin,
  CheckCircle2,
  XCircle,
  Minus,
  Loader2,
} from "lucide-react";

const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Compare", href: "#compare" },
  { label: "Pricing", href: "#pricing" },
];

const SCAN_ROWS = [
  { label: "Largest Contentful Paint", value: "1.8s", status: "pass" },
  { label: "Cumulative Layout Shift", value: "0.04", status: "pass" },
  { label: "HSTS header", value: "present", status: "pass" },
  { label: "Content-Security-Policy", value: "missing", status: "fail" },
  { label: "Meta description", value: "1 page missing", status: "warn" },
  { label: "Sitemap.xml", value: "found", status: "pass" },
];

const STEPS = [
  {
    n: "01",
    title: "Paste a URL",
    body: "No install, no account. Drop in any public URL and Vexora queues the scan immediately.",
  },
  {
    n: "02",
    title: "We run five engines in parallel",
    body: "Performance, security headers, SEO structure, accessibility, and crawlability checks run at once, not in sequence.",
  },
  {
    n: "03",
    title: "Get a fix list, not just a score",
    body: "Every issue is ranked by impact and paired with the exact change to make — the score is a summary, not the deliverable.",
  },
];

const FEATURES = [
  {
    title: "Performance engine",
    description:
      "Field and lab Core Web Vitals — LCP, CLS, INP — traced back to the specific request, script, or image causing the slowdown.",
  },
  {
    title: "Security scanning",
    description:
      "Response headers, TLS configuration, and mixed-content checks, so a missing CSP or expired cert doesn't slip past a demo.",
  },
  {
    title: "SEO intelligence",
    description:
      "Meta structure, structured data, canonical tags, and crawlability scored against what search engines actually index.",
  },
  {
    title: "Accessibility audit",
    description:
      "Contrast ratios, landmark structure, and label coverage checked against WCAG 2.2 AA — the bar most audits quietly skip.",
  },
  {
    title: "Shareable reports",
    description:
      "A clean, branded report link for every scan — send it to a client or teammate without exporting or formatting anything.",
  },
  {
    title: "Re-scan on change",
    description:
      "Track a site over time and see whether last week's fix actually moved the score, instead of guessing.",
  },
];

const COMPARE_ROWS = [
  { label: "Core Web Vitals (field + lab data)", vexora: true, legacy: true },
  { label: "Security header & TLS analysis", vexora: true, legacy: "partial" },
  { label: "Fixes ranked by impact, not just listed", vexora: true, legacy: false },
  { label: "Accessibility (WCAG 2.2) scoring", vexora: true, legacy: false },
  { label: "Re-scan history & trend tracking", vexora: true, legacy: "partial" },
  { label: "Shareable client-ready report link", vexora: true, legacy: false },
  { label: "Free tier with no card required", vexora: true, legacy: false },
];

const PLANS = [
  {
    name: "Free",
    price: "$0",
    cadence: "forever",
    description: "For a one-off check before you ship.",
    features: ["3 scans / month", "Full performance + SEO report", "Email delivery"],
  },
  {
    name: "Pro",
    price: "$19",
    cadence: "/ month",
    description: "For freelancers auditing client sites.",
    features: [
      "Unlimited scans",
      "Security + accessibility audits",
      "Branded, shareable reports",
      "Re-scan history",
    ],
    highlighted: true,
  },
  {
    name: "Team",
    price: "$49",
    cadence: "/ month",
    description: "For agencies tracking many sites at once.",
    features: [
      "Everything in Pro",
      "Unlimited team seats",
      "Scheduled weekly re-scans",
      "Priority support",
    ],
  },
];

function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M4 6 L16 26 L28 6"
        fill="none"
        stroke="url(#vexora-mark)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11 6 L16 14.5 L21 6"
        fill="none"
        stroke="currentColor"
        className="text-amber-400/40"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="vexora-mark" x1="4" y1="6" x2="28" y2="26">
          <stop offset="0" stopColor="#F0B429" />
          <stop offset="1" stopColor="#F0B429" stopOpacity="0.55" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === "pass")
    return <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />;
  if (status === "fail")
    return <XCircle size={15} className="shrink-0 text-rose-400" />;
  return <Minus size={15} className="shrink-0 text-amber-400" />;
}

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [scanning, setScanning] = useState(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!url) return;
    setScanning(true);
    window.setTimeout(() => setScanning(false), 1400);
  }

  return (
    <div
      className="min-h-screen bg-[#0A0E14] text-[#E7E9EE] antialiased"
      style={{ fontFamily: "var(--font-sans, 'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif)" }}
    >
      {/* NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0A0E14]/90 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
          </Link>

          <div className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="text-sm text-[#8B93A7] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded-sm"
              >
                {link.label}
              </a>
            ))}
            <Link
              href="/sample-report"
              className="text-sm text-[#8B93A7] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded-sm"
            >
              Sample report
            </Link>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            <Link
              href="/sign-in"
              className="rounded-md border border-white/15 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
            >
              Get started
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-md p-2 text-[#8B93A7] hover:bg-white/5 md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </nav>

        {menuOpen && (
          <div className="border-t border-white/[0.06] bg-[#0A0E14] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-1">
              {[...NAV_LINKS, { label: "Sample report", href: "/sample-report" }].map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md px-3 py-2.5 text-sm text-[#8B93A7] hover:bg-white/5 hover:text-white"
                >
                  {link.label}
                </a>
              ))}
              <Link
                href="/sign-in"
                onClick={() => setMenuOpen(false)}
                className="mt-2 rounded-md border border-white/15 px-4 py-2.5 text-center text-sm font-medium text-white"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                onClick={() => setMenuOpen(false)}
                className="rounded-md bg-amber-400 px-4 py-2.5 text-center text-sm font-semibold text-[#0A0E14]"
              >
                Get started
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* HERO */}
      <section id="audit" className="px-4 pb-20 pt-16 sm:px-6 sm:pt-20 lg:px-8">
        <div className="mx-auto grid max-w-6xl gap-14 lg:grid-cols-[1.05fr_1fr] lg:items-center">
          {/* Left: copy + input */}
          <div>
            <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Find out what's actually wrong with your site.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[#8B93A7] sm:text-lg">
              Vexora scans performance, security headers, SEO structure, and
              accessibility in one pass, then ranks every issue by how much
              it's costing you — not just how it scores.
            </p>

            <form onSubmit={handleSubmit} className="mt-9 flex max-w-lg flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6274]"
                />
                <input
                  type="url"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="yourwebsite.com"
                  className="w-full rounded-md border border-white/10 bg-white/[0.03] py-3 pl-10 pr-4 text-sm text-white placeholder:text-[#5B6274] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                />
              </div>
              <button
                type="submit"
                disabled={scanning}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md bg-amber-400 px-5 py-3 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
              >
                {scanning ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Scanning
                  </>
                ) : (
                  <>
                    Run audit
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
            <p className="mt-3 text-xs text-[#5B6274]">
              No signup required. Results in under a minute.
            </p>
          </div>

          {/* Right: live scan console */}
          <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span
                className="text-xs text-[#5B6274]"
                style={{ fontFamily: "var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace)" }}
              >
                scan · yourwebsite.com
              </span>
              <span className="rounded-full bg-emerald-400/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                4 passed · 1 failed · 1 warning
              </span>
            </div>
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {SCAN_ROWS.map((row) => (
                <li key={row.label} className="flex items-center justify-between gap-4 py-2.5">
                  <span className="flex items-center gap-2.5 text-sm text-[#C6CAD6]">
                    <StatusIcon status={row.status} />
                    {row.label}
                  </span>
                  <span
                    className="shrink-0 text-xs text-[#8B93A7]"
                    style={{ fontFamily: "var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace)" }}
                  >
                    {row.value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="border-t border-white/[0.06] px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">How a scan runs</h2>
          <div className="mt-10 grid gap-8 sm:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.n}>
                <span
                  className="text-sm text-amber-400"
                  style={{ fontFamily: "var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace)" }}
                >
                  {step.n}
                </span>
                <h3 className="mt-2 text-lg font-medium text-white">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#8B93A7]">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="border-t border-white/[0.06] px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">
            Everything a real audit needs
          </h2>
          <p className="mt-2 max-w-xl text-sm text-[#8B93A7]">
            No module is bolted on. Every score below comes from the same scan
            and points back to a specific fix.
          </p>
          <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <h3 className="text-base font-medium text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#8B93A7]">{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section id="compare" className="border-t border-white/[0.06] px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">
            Vexora vs. a typical audit tool
          </h2>
          <p className="mt-2 text-sm text-[#8B93A7]">
            Most tools stop at a score. Vexora tells you what to change.
          </p>

          <div className="mt-8 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left text-[#8B93A7]">
                  <th className="py-3 pr-4 font-normal">Capability</th>
                  <th className="py-3 px-4 text-center font-medium text-white">Vexora</th>
                  <th className="py-3 pl-4 text-center font-normal">Typical tool</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((row) => (
                  <tr key={row.label} className="border-b border-white/[0.06]">
                    <td className="py-3.5 pr-4 text-[#C6CAD6]">{row.label}</td>
                    <td className="py-3.5 px-4 text-center">
                      <CompareMark value={row.vexora} accent />
                    </td>
                    <td className="py-3.5 pl-4 text-center">
                      <CompareMark value={row.legacy} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="border-t border-white/[0.06] px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Pricing</h2>
          <p className="mt-2 text-sm text-[#8B93A7]">
            Start free. Upgrade only once scans become part of how you work.
          </p>

          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-lg border p-6 ${
                  plan.highlighted
                    ? "border-amber-400/40 bg-amber-400/[0.04]"
                    : "border-white/10 bg-white/[0.02]"
                }`}
              >
                {plan.highlighted && (
                  <span className="text-xs font-medium text-amber-400">Most teams start here</span>
                )}
                <h3 className="mt-1 text-lg font-medium text-white">{plan.name}</h3>
                <p className="mt-1 flex items-baseline gap-1">
                  <span className="text-3xl font-semibold text-white">{plan.price}</span>
                  <span className="text-sm text-[#8B93A7]">{plan.cadence}</span>
                </p>
                <p className="mt-3 text-sm text-[#8B93A7]">{plan.description}</p>
                <ul className="mt-5 flex flex-col gap-2.5">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-[#C6CAD6]">
                      <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-400" />
                      {f}
                    </li>
                  ))}
                </ul>
                <a
                  href="#audit"
                  className={`mt-6 block rounded-md px-4 py-2.5 text-center text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14] ${
                    plan.highlighted
                      ? "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
                      : "border border-white/15 text-white hover:bg-white/5"
                  }`}
                >
                  {plan.name === "Free" ? "Start scanning" : `Choose ${plan.name}`}
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer id="contact" className="border-t border-white/[0.06] px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <Logo className="h-7 w-7" />
              <span className="text-base font-semibold text-white">Vexora</span>
            </div>
            <p className="mt-3 max-w-xs text-sm text-[#5B6274]">
              Security and performance auditing for teams that ship fast.
            </p>
          </div>

          <div className="flex flex-col gap-2 text-sm text-[#8B93A7]">
            <a
              href="mailto:fahadkhanhereok@gmail.com"
              className="inline-flex items-center gap-2 transition-colors hover:text-white"
            >
              <Mail size={16} />
              fahadkhanhereok@gmail.com
            </a>
            <span className="inline-flex items-center gap-2">
              <MapPin size={16} />
              Lahore, Pakistan
            </span>
          </div>
        </div>

        <div className="mx-auto mt-10 max-w-6xl border-t border-white/[0.06] pt-6 text-center text-xs text-[#42485A]">
          © {new Date().getFullYear()} Vexora. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

function CompareMark({ value, accent }: { value: boolean | string; accent?: boolean }) {
  if (value === true)
    return (
      <CheckCircle2
        size={17}
        className={`mx-auto ${accent ? "text-amber-400" : "text-emerald-400"}`}
      />
    );
  if (value === "partial") return <Minus size={17} className="mx-auto text-[#8B93A7]" />;
  return <XCircle size={17} className="mx-auto text-[#42485A]" />;
}