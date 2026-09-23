"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Menu,
  X,
  Search,
  ShieldCheck,
  Gauge,
  FileSearch2,
  Lock,
  ArrowRight,
  MapPin,
  Mail,
  Zap,
} from "lucide-react";

const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "Sample Report", href: "/sample-report" },
  { label: "Pricing", href: "#pricing" },
  { label: "Contact", href: "#contact" },
];

const METRICS = [
  {
    icon: Gauge,
    title: "Overall Score",
    value: "9.2/10",
    detail: "Aggregated across performance, SEO, security & accessibility.",
  },
  {
    icon: ShieldCheck,
    title: "Security Headers",
    value: "100%",
    detail: "CSP, HSTS, X-Frame-Options & more fully validated.",
  },
  {
    icon: Zap,
    title: "Performance",
    value: "94/100",
    detail: "Core Web Vitals: LCP, CLS and INP all in the green.",
  },
  {
    icon: FileSearch2,
    title: "SEO & Meta Structure",
    value: "98/100",
    detail: "Meta tags, structured data & sitemap fully audited.",
  },
];

const FEATURES = [
  {
    icon: Gauge,
    title: "Performance Engine",
    description:
      "Deep Core Web Vitals analysis with actionable, prioritized fixes for real-world speed gains.",
  },
  {
    icon: Lock,
    title: "Security Scanning",
    description:
      "Full header, SSL/TLS and vulnerability checks so nothing slips through unnoticed.",
  },
  {
    icon: FileSearch2,
    title: "SEO Intelligence",
    description:
      "Meta structure, schema markup and crawlability scoring built for modern search engines.",
  },
];

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [url, setUrl] = useState("");

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 antialiased">
      {/* NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#07090e]/90 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-teal-500 font-bold text-slate-950">
              V
            </span>
            <span className="text-lg font-semibold tracking-tight text-white">
              Vexora
            </span>
          </Link>

          <div className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="text-sm font-medium text-slate-300 transition-colors hover:text-cyan-400"
              >
                {link.label}
              </Link>
            ))}
          </div>

          <div className="hidden md:block">
            <Link
              href="#audit"
              className="rounded-lg bg-gradient-to-r from-cyan-400 to-teal-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
            >
              Run Free Audit
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-md p-2 text-slate-300 hover:bg-slate-800/60 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </nav>

        {menuOpen && (
          <div className="border-t border-slate-800/80 bg-[#07090e] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/60 hover:text-cyan-400"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="#audit"
                onClick={() => setMenuOpen(false)}
                className="mt-1 rounded-lg bg-gradient-to-r from-cyan-400 to-teal-500 px-4 py-2 text-center text-sm font-semibold text-slate-950"
              >
                Run Free Audit
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* HERO */}
      <section id="audit" className="relative overflow-hidden px-4 pb-16 pt-16 sm:px-6 sm:pb-24 sm:pt-24 lg:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(ellipse_at_top,_rgba(45,212,191,0.15),_transparent_60%)]"
          aria-hidden="true"
        />
        <div className="mx-auto max-w-4xl text-center">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-4 py-1.5 text-xs font-medium text-cyan-400">
            <ShieldCheck size={14} />
            Security &amp; Performance Engine
          </span>
          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Audit any website in{" "}
            <span className="bg-gradient-to-r from-cyan-400 to-teal-400 bg-clip-text text-transparent">
              seconds
            </span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-400 sm:text-lg">
            Vexora scans performance, security headers, SEO structure and accessibility,
            then hands you a prioritized fix list — no guesswork required.
          </p>

          <form
            onSubmit={(e) => e.preventDefault()}
            className="mx-auto mt-10 flex max-w-xl flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                size={18}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://yourwebsite.com"
                className="w-full rounded-xl border border-slate-800 bg-slate-900/60 py-3.5 pl-11 pr-4 text-sm text-slate-100 placeholder:text-slate-500 outline-none ring-cyan-400/40 transition focus:border-cyan-400/60 focus:ring-2"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-cyan-400 to-teal-500 px-6 py-3.5 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
            >
              Analyze Now
              <ArrowRight size={16} />
            </button>
          </form>
          <p className="mt-3 text-xs text-slate-500">
            Free scan · No signup required ·{" "}
            <Link href="/sample-report" className="text-cyan-400 hover:underline">
              View a sample report
            </Link>
          </p>
        </div>

        {/* METRICS */}
        <div className="mx-auto mt-16 grid max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {METRICS.map(({ icon: Icon, title, value, detail }) => (
            <div
              key={title}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 transition-colors hover:border-slate-700"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-400/10 text-cyan-400">
                <Icon size={20} />
              </div>
              <p className="text-2xl font-bold text-white">{value}</p>
              <p className="mt-1 text-sm font-medium text-slate-300">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="border-t border-slate-800/80 px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold text-white sm:text-4xl">
              Everything your audit needs
            </h2>
            <p className="mt-3 text-slate-400">
              Built to go further than legacy tools — clear scoring, real fixes, no fluff.
            </p>
          </div>
          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 transition-colors hover:border-cyan-400/40"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-cyan-400/10 text-cyan-400">
                  <Icon size={22} />
                </div>
                <h3 className="text-lg font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer id="contact" className="border-t border-slate-800/80 px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-cyan-400 to-teal-500 text-sm font-bold text-slate-950">
                V
              </span>
              <span className="text-base font-semibold text-white">Vexora</span>
            </div>
            <p className="mt-3 max-w-xs text-sm text-slate-500">
              Security &amp; performance auditing, built for teams that ship fast.
            </p>
          </div>

          <div className="flex flex-col gap-2 text-sm text-slate-400">
            <a
              href="mailto:fahadkhanhereok@gmail.com"
              className="inline-flex items-center gap-2 transition-colors hover:text-cyan-400"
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

        <div className="mx-auto mt-10 max-w-6xl border-t border-slate-800/80 pt-6 text-center text-xs text-slate-600">
          © {new Date().getFullYear()} Vexora. All rights reserved.
        </div>
      </footer>
    </div>
  );
}