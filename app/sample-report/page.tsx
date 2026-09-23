"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Menu,
  X,
  Gauge,
  ShieldCheck,
  Zap,
  FileSearch2,
  CheckCircle2,
  AlertTriangle,
  Mail,
  MapPin,
} from "lucide-react";

const NAV_LINKS = [
  { label: "Features", href: "/#features" },
  { label: "Sample Report", href: "/sample-report" },
  { label: "Pricing", href: "/#pricing" },
  { label: "Contact", href: "/#contact" },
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

const PERFORMANCE_ROWS: { label: string; value: string; status: "good" | "warn" }[] = [
  { label: "Largest Contentful Paint (LCP)", value: "1.4s", status: "good" },
  { label: "Cumulative Layout Shift (CLS)", value: "0.02", status: "good" },
  { label: "Interaction to Next Paint (INP)", value: "112ms", status: "good" },
  { label: "Time to First Byte (TTFB)", value: "320ms", status: "warn" },
];

const SECURITY_ROWS: { label: string; status: "good" | "warn" }[] = [
  { label: "Content-Security-Policy", status: "good" },
  { label: "Strict-Transport-Security", status: "good" },
  { label: "X-Frame-Options", status: "good" },
  { label: "X-Content-Type-Options", status: "good" },
];

const SEO_ROWS: { label: string; status: "good" | "warn" }[] = [
  { label: "Meta title & description", status: "good" },
  { label: "Structured data (schema.org)", status: "good" },
  { label: "XML sitemap present", status: "good" },
  { label: "Canonical tags", status: "warn" },
];

function StatusRow({
  label,
  value,
  status,
}: {
  label: string;
  value?: string;
  status: "good" | "warn";
}) {
  const isGood = status === "good";
  return (
    <div className="flex items-center justify-between border-b border-slate-800/70 py-3 last:border-0">
      <div className="flex items-center gap-2.5">
        {isGood ? (
          <CheckCircle2 size={16} className="shrink-0 text-teal-400" />
        ) : (
          <AlertTriangle size={16} className="shrink-0 text-amber-400" />
        )}
        <span className="text-sm text-slate-300">{label}</span>
      </div>
      {value && <span className="text-sm font-medium text-slate-100">{value}</span>}
    </div>
  );
}

export default function SampleReportPage() {
  const [menuOpen, setMenuOpen] = useState(false);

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
              href="/"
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
                href="/"
                onClick={() => setMenuOpen(false)}
                className="mt-1 rounded-lg bg-gradient-to-r from-cyan-400 to-teal-500 px-4 py-2 text-center text-sm font-semibold text-slate-950"
              >
                Run Free Audit
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {/* BACK NAVIGATION */}
        <Link
          href="/"
          className="group mb-8 inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-400"
        >
          <ArrowLeft
            size={16}
            className="transition-transform group-hover:-translate-x-0.5"
          />
          Back to Home
        </Link>

        {/* HEADER */}
        <div className="mb-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-4 py-1.5 text-xs font-medium text-cyan-400">
            Sample Report
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Audit results for{" "}
            <span className="bg-gradient-to-r from-cyan-400 to-teal-400 bg-clip-text text-transparent">
              example.com
            </span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Scanned just now · Full breakdown across performance, security &amp; SEO
          </p>
        </div>

        {/* METRICS */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

        {/* DETAILED BREAKDOWN */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <Zap size={18} className="text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">Performance</h2>
            </div>
            {PERFORMANCE_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">Security Headers</h2>
            </div>
            {SECURITY_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <FileSearch2 size={18} className="text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">SEO &amp; Meta Structure</h2>
            </div>
            {SEO_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-800/80 px-4 py-12 sm:px-6 lg:px-8">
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