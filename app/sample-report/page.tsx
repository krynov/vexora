import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSearch2,
  Gauge,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

const METRICS = [
  {
    icon: Gauge,
    title: "Overall score",
    value: "9.2/10",
    detail: "Aggregated across performance, SEO, security and accessibility.",
  },
  {
    icon: ShieldCheck,
    title: "Security headers",
    value: "100%",
    detail: "CSP, HSTS, X-Frame-Options and more fully validated.",
  },
  {
    icon: Zap,
    title: "Performance",
    value: "94/100",
    detail: "Core Web Vitals: LCP, CLS and INP all in the green.",
  },
  {
    icon: FileSearch2,
    title: "SEO & meta",
    value: "98/100",
    detail: "Meta tags, structured data and sitemap fully audited.",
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
    <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] py-3 last:border-0">
      <div className="flex min-w-0 items-center gap-2.5">
        {isGood ? (
          <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
        ) : (
          <AlertTriangle size={16} className="shrink-0 text-amber-400" />
        )}
        <span className="text-sm text-slate-300">{label}</span>
      </div>
      {value && <span className="shrink-0 text-sm font-medium text-slate-100">{value}</span>}
    </div>
  );
}

export default function SampleReportPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-4 py-1.5 text-xs font-medium text-amber-300">
            Sample report
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Audit results for{" "}
            <span className="bg-gradient-to-r from-amber-200 to-amber-400 bg-clip-text text-transparent">
              example.com
            </span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Scanned just now · Full breakdown across performance, security &amp; SEO
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {METRICS.map(({ icon: Icon, title, value, detail }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 transition-colors hover:border-white/20"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-400/10 text-amber-400">
                <Icon size={20} />
              </div>
              <p className="text-2xl font-bold text-white">{value}</p>
              <p className="mt-1 text-sm font-medium text-slate-300">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{detail}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-white">Priority fix</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                Add explicit <code className="text-amber-200">canonical</code> tags to every page.
                Two URLs currently resolve to the same content, which can split ranking signals.
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-slate-300">
                <code>{`<link rel="canonical" href="https://example.com/page" />`}</code>
              </pre>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <Zap size={18} className="text-amber-400" />
              <h2 className="text-sm font-semibold text-white">Performance</h2>
            </div>
            {PERFORMANCE_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-amber-400" />
              <h2 className="text-sm font-semibold text-white">Security headers</h2>
            </div>
            {SECURITY_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <FileSearch2 size={18} className="text-amber-400" />
              <h2 className="text-sm font-semibold text-white">SEO &amp; meta structure</h2>
            </div>
            {SEO_ROWS.map((row) => (
              <StatusRow key={row.label} {...row} />
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#080b11] p-6 sm:flex-row">
          <div>
            <h2 className="text-base font-semibold text-white">This is a sample, not a mock-up.</h2>
            <p className="mt-1 text-sm text-slate-400">
              Run the same engine against your own URL and get the real findings.
            </p>
          </div>
          <Link
            href="/#audit"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
          >
            Audit my site
            <ArrowRight size={16} />
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
