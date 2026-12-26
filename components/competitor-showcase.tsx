import Link from "next/link";
import {
  Swords,
  Trophy,
  TrendingUp,
  Award,
  ListChecks,
  Share2,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Gauge,
  Search,
  Accessibility,
  FileCode2,
  Layers,
  ScanLine,
  Target,
} from "lucide-react";

const CAPABILITIES = [
  {
    icon: Layers,
    title: "Side-by-side scoring",
    body: "Your site and the competitor graded on the exact same rubric — no skewed categories.",
  },
  {
    icon: Trophy,
    title: "Category winners",
    body: "Every check declares a winner, so you see precisely where you lead and where you trail.",
  },
  {
    icon: TrendingUp,
    title: "Score deltas",
    body: "Point-by-point gaps across security, SEO, performance and accessibility, at a glance.",
  },
  {
    icon: ListChecks,
    title: "Dual priority fixes",
    body: "Copy-ready patches for both sites, ranked by impact — close the gap in one sprint.",
  },
  {
    icon: Share2,
    title: "Shareable VS report",
    body: "Export a clean comparison as PDF, JSON or Markdown and drop it straight into a deck.",
  },
  {
    icon: RefreshCw,
    title: "Re-run after fixes",
    body: "Re-scan either site and watch the deltas flip as the fixes land.",
  },
];

const SAMPLE_CATEGORIES = [
  { label: "Security", you: 96, rival: 82, icon: ShieldCheck },
  { label: "Performance", you: 91, rival: 88, icon: Gauge },
  { label: "SEO", you: 94, rival: 90, icon: Search },
  { label: "Accessibility", you: 89, rival: 74, icon: Accessibility },
];

const CHECKS_MARQUEE = [
  "CSP headers",
  "TLS chain",
  "Core Web Vitals",
  "Meta tags",
  "Alt coverage",
  "Robots.txt",
  "Canonical tags",
  "Cache-Control",
  "HSTS preload",
  "Sitemap health",
  "Open Graph",
  "Lazy loading",
  "Redirect chains",
  "Structured data",
];

function barTone(value: number) {
  if (value >= 90) return "bg-emerald-400";
  if (value >= 75) return "bg-amber-400";
  return "bg-rose-400";
}

export function CompetitorShowcase() {
  return (
    <section
      id="competitor"
      className="relative overflow-hidden border-t border-white/5 bg-[#080b11] py-20 sm:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[26rem] w-[52rem] -translate-x-1/2 rounded-full bg-amber-400/[0.05] blur-[120px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3.5 py-1.5 text-xs font-medium text-amber-300">
            <Swords size={14} />
            Competitor VS Battle
          </span>
          <h2 className="mt-5 text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Put your site{" "}
            <span className="ux-gradient-text">head-to-head</span> with a rival.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-slate-400">
            Same rubric, same live checks, two sites. See exactly where you win, where you lose,
            and the shortest path to closing the gap.
          </p>
        </div>

        {/* VS battle visual — labelled as an example so live numbers are never implied. */}
        <p className="mt-10 text-center text-[11px] font-medium uppercase tracking-[0.18em] text-slate-500">
          Example battle
        </p>
        <div className="mx-auto mt-3 grid max-w-4xl items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
          <SiteCard
            name="yoursite.com"
            tag="You"
            score={93}
            accent="amber"
            categories={SAMPLE_CATEGORIES.map((c) => ({ label: c.label, value: c.you }))}
          />

          <div className="relative flex items-center justify-center py-4 md:py-0">
            <div className="ux-pulse flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-[#0b0f17] text-amber-400">
              <Swords size={22} />
            </div>
          </div>

          <SiteCard
            name="rival.com"
            tag="Rival"
            score={84}
            accent="slate"
            categories={SAMPLE_CATEGORIES.map((c) => ({ label: c.label, value: c.rival }))}
          />
        </div>

        {/* Delta strip */}
        <div className="mx-auto mt-6 flex max-w-4xl flex-wrap items-center justify-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 font-medium text-emerald-300">
            <TrendingUp size={13} /> +9 overall
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 font-medium text-emerald-300">
            <Award size={13} /> 4 of 4 categories
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 font-medium text-amber-300">
            <Target size={13} /> 12 gaps found
          </span>
        </div>

        {/* Capability grid */}
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map(({ icon: Icon, title, body }) => (
            <div
              key={title}
              className="ux-lift group rounded-2xl border border-white/10 bg-white/[0.02] p-6 hover:border-amber-400/30 hover:bg-white/[0.04]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-transform duration-200 group-hover:scale-110">
                <Icon size={20} />
              </div>
              <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
            </div>
          ))}
        </div>

        {/* Live checks marquee */}
        <div className="ux-pause-on-hover relative mt-14 overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] py-3">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-[#080b11] to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[#080b11] to-transparent" />
          <div className="ux-marquee-track flex w-max items-center gap-8 whitespace-nowrap">
            {[...CHECKS_MARQUEE, ...CHECKS_MARQUEE].map((check, i) => (
              <span
                key={`${check}-${i}`}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400"
              >
                <ScanLine size={12} className="text-amber-400" />
                {check}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/battle"
            className="ux-press ux-sheen group inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
          >
            <Swords size={16} />
            Start a battle
            <ArrowRight size={16} className="ux-arrow" />
          </Link>
          <Link
            href="/sample-report"
            className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.07]"
          >
            <FileCode2 size={15} />
            See a VS report
          </Link>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          Verified accounts can run head-to-head battles · each uses 1 scan from your daily
          allowance (Free 2, Standard 5, Pro 8)
        </p>
      </div>
    </section>
  );
}

function SiteCard({
  name,
  tag,
  score,
  accent,
  categories,
}: {
  name: string;
  tag: string;
  score: number;
  accent: "amber" | "slate";
  categories: { label: string; value: number }[];
}) {
  const isAmber = accent === "amber";
  return (
    <div
      className={`ux-lift relative overflow-hidden rounded-2xl border p-6 ${
        isAmber
          ? "border-amber-400/30 bg-gradient-to-b from-amber-400/[0.08] to-transparent"
          : "border-white/10 bg-white/[0.02]"
      }`}
    >
      <div className="ux-scanline" aria-hidden="true" />
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-400">{tag}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-white">
            <span className={`h-1.5 w-1.5 rounded-full ${isAmber ? "bg-amber-400" : "bg-slate-500"}`} />
            {name}
          </p>
        </div>
        <div className="text-right">
          <p className={`text-3xl font-black ${isAmber ? "text-amber-300" : "text-white"}`}>
            {score}
          </p>
          <p className="text-[11px] text-slate-500">overall</p>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {categories.map((c) => (
          <div key={c.label}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{c.label}</span>
              <span className="font-medium text-slate-300">{c.value}</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
              <div
                className={`h-full rounded-full ${barTone(c.value)}`}
                style={{ width: `${c.value}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}