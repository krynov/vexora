"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Loader2, Radar, Search } from "lucide-react";
import { useSession } from "@/components/use-session";
import { useAudits } from "@/components/use-audits";

function scoreColor(score: number): string {
  if (score >= 8) return "text-emerald-300";
  if (score >= 5) return "text-amber-300";
  return "text-rose-300";
}

function formatDate(value: number): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DashboardAuditsPage() {
  const { session } = useSession();
  const { loading, error, audits } = useAudits(session?.uid ?? null, 100);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return audits;
    return audits.filter(
      (audit) =>
        audit.hostname.toLowerCase().includes(needle) ||
        audit.url.toLowerCase().includes(needle)
    );
  }, [audits, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Audit history</h2>
          <p className="mt-1 text-sm text-slate-400">
            Every scan from the app and the API, newest first.
          </p>
        </div>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search hostname or URL"
            className="w-full rounded-lg border border-white/10 bg-white/[0.03] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20 sm:w-72"
          />
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          Loading audits…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {!loading && !error && audits.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
          <Radar size={26} className="mx-auto text-amber-400" />
          <h3 className="mt-3 text-base font-semibold text-white">No audits yet</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm text-slate-400">
            Run a scan and it will show up here automatically.
          </p>
          <Link
            href="/#audit"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
          >
            Run a free audit
          </Link>
        </div>
      )}

      {!loading && !error && audits.length > 0 && filtered.length === 0 && (
        <p className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-400">
          No audits match “{query.trim()}”.
        </p>
      )}

      {filtered.length > 0 && (
        <ul className="space-y-2.5">
          {filtered.map((audit) => (
            <li key={audit.id}>
              <Link
                href={`/dashboard/audits/${audit.id}`}
                className="group flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-white/20 hover:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                      {audit.hostname}
                    </span>
                    <span className={`text-sm font-bold ${scoreColor(audit.overallScore)}`}>
                      {audit.overallScore.toFixed(1)}/10
                    </span>
                    {audit.fixCount > 0 && (
                      <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                        {audit.fixCount} fix{audit.fixCount === 1 ? "" : "es"}
                      </span>
                    )}
                    {audit.source === "api" && (
                      <span className="rounded-full bg-sky-400/10 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                        API
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500">{audit.url}</p>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(audit.createdAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs text-slate-400">
                  <span>
                    {audit.failCount} failed · {audit.warnCount} warnings
                  </span>
                  <ArrowUpRight size={15} className="text-slate-600 group-hover:text-slate-300" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
