import Link from "next/link";
import {
  Accessibility,
  ArrowRight,
  BadgeCheck,
  Braces,
  Check,
  Cookie,
  Database,
  FileCode2,
  Gauge,
  Images,
  Link2,
  Lock,
  Mail,
  Megaphone,
  Network,
  PenLine,
  Plug,
  Search,
  Server,
  Share2,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  CATEGORY_COUNT,
  CHECKS_PER_CATEGORY,
  CHECK_CATALOG,
} from "@/lib/audit/checks";

const ICONS: Record<string, React.ComponentType<{ size?: number | string; className?: string }>> = {
  seo: Search,
  "security-headers": ShieldCheck,
  tls: Lock,
  performance: Gauge,
  accessibility: Accessibility,
  "email-auth": Mail,
  "dns-security": Network,
  "server-hardening": Server,
  "social-metadata": Share2,
  mobile: Smartphone,
  "html-structure": FileCode2,
  "third-party": Plug,
  "image-optimization": Images,
  "broken-links": Link2,
  "trust-signals": BadgeCheck,
  "structured-data": Braces,
  monetization: Megaphone,
  "content-quality": PenLine,
  privacy: Cookie,
  caching: Database,
};

export default function WhatWeCheckPage() {
  const totalChecks = CATEGORY_COUNT * CHECKS_PER_CATEGORY;

  return (
    <main id="main-content" className="min-h-screen bg-[#07090e] text-[#E7E9EE]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
            What we check
          </p>
          <h1 className="mt-3 text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {CATEGORY_COUNT} categories. {totalChecks} real checks.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-400">
            Every row below runs against a live fetch — real response headers, DNS records, a TLS
            handshake, the served HTML and link probes. Nothing is cached, sampled or invented.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-slate-300">
              <ShieldCheck size={13} className="text-emerald-400" />
              {CATEGORY_COUNT} categories
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-slate-300">
              <Check size={13} className="text-amber-400" />
              {CHECKS_PER_CATEGORY} checks each
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-slate-300">
              <Gauge size={13} className="text-sky-400" />
              {totalChecks} total tests
            </span>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {CHECK_CATALOG.map((category, index) => {
            const Icon = ICONS[category.id] ?? ShieldCheck;
            return (
              <section
                key={category.id}
                className="ux-lift group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] p-6 transition-all duration-300 hover:border-amber-400/30 hover:bg-white/[0.04]"
                style={{ touchAction: "pan-y pinch-zoom" }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/25 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-transform duration-200 group-hover:scale-110">
                      <Icon size={20} />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-white">{category.title}</h2>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                        {category.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="rounded-full bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                      {category.checks.length} checks
                    </span>
                  </div>
                </div>

                <ul className="mt-5 grid gap-x-5 gap-y-2 sm:grid-cols-2">
                  {category.checks.map((check) => (
                    <li
                      key={check.label}
                      className="flex items-start gap-2 text-xs leading-relaxed text-slate-400"
                      title={check.hint}
                    >
                      <Check size={11} className="mt-0.5 shrink-0 text-emerald-400" />
                      <span>{check.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-5 sm:flex-row">
          <p className="text-sm text-slate-400">
            All {totalChecks} checks run on a single audit in about 15 seconds.
          </p>
          <Link
            href="/#audit"
            className="ux-press ux-sheen inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
          >
            Run a live audit
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </main>
  );
}
