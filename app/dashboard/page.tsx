"use client";

import Link from "next/link";
import { useMemo, type ComponentType } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Gauge,
  Loader2,
  Radar,
  TrendingDown,
  TrendingUp,
  Wrench,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useSession } from "@/components/use-session";
import { useAudits } from "@/components/use-audits";
import type { AuditSummary } from "@/lib/audit/history";

function scoreColor(score: number): string {
  if (score >= 8) return "text-emerald-300";
  if (score >= 5) return "text-amber-300";
  return "text-rose-300";
}

function formatDate(value: number): string {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "text-white",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  tone?: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <Icon size={15} className="text-slate-500" />
      </div>
      <p className={`mt-2 text-2xl font-bold ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function TrendChart({ audits }: { audits: AuditSummary[] }) {
  const data = useMemo(
    () =>
      [...audits]
        .reverse()
        .slice(-20)
        .map((audit) => ({
          label: new Date(audit.createdAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
          score: Number(audit.overallScore.toFixed(1)),
        })),
    [audits]
  );

  if (data.length < 2) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[0.01] text-sm text-slate-500">
        Run at least two audits to see your score trend.
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid stroke="#1c2230" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "#6b7280", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={[0, 10]}
            tick={{ fill: "#6b7280", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "#0B0F17",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              color: "#e5e7eb",
              fontSize: 12,
            }}
            labelStyle={{ color: "#9ca3af" }}
          />
          <Line
            type="monotone"
            dataKey="score"
            stroke="#f0b429"
            strokeWidth={2.5}
            dot={{ r: 3, fill: "#f0b429" }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function RiskCategories({ audits }: { audits: AuditSummary[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { title: string; sum: number; count: number }>();
    for (const audit of audits) {
      for (const category of audit.categories) {
        if (category.score < 0) continue;
        const entry = map.get(category.id) ?? { title: category.title, sum: 0, count: 0 };
        entry.sum += category.score;
        entry.count += 1;
        map.set(category.id, entry);
      }
    }
    return [...map.entries()]
      .map(([id, entry]) => ({
        id,
        title: entry.title,
        average: entry.sum / Math.max(1, entry.count),
      }))
      .sort((a, b) => a.average - b.average)
      .slice(0, 4);
  }, [audits]);

  if (rows.length === 0) {
    return <p className="text-sm text-slate-500">No category data yet.</p>;
  }

  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.id}>
          <div className="flex items-center justify-between text-sm">
            <span className="truncate text-slate-300">{row.title}</span>
            <span className={`ml-2 shrink-0 font-semibold ${scoreColor(row.average)}`}>
              {row.average.toFixed(1)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/5">
            <div
              className={`h-full rounded-full ${
                row.average >= 8
                  ? "bg-emerald-400"
                  : row.average >= 5
                    ? "bg-amber-400"
                    : "bg-rose-400"
              }`}
              style={{ width: `${Math.max(2, Math.min(100, row.average * 10))}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardOverviewPage() {
  const { session } = useSession();
  const uid = session?.uid ?? null;
  const { loading, error, audits } = useAudits(uid, 100);

  const stats = useMemo(() => {
    if (audits.length === 0) {
      return { total: 0, latest: null as number | null, average: null as number | null, fixes: 0 };
    }
    const scores = audits.map((audit) => audit.overallScore);
    return {
      total: audits.length,
      latest: scores[0],
      average: scores.reduce((sum, score) => sum + score, 0) / scores.length,
      fixes: audits.reduce((sum, audit) => sum + audit.fixCount, 0),
    };
  }, [audits]);

  const previous = audits[1]?.overallScore ?? null;
  const delta = stats.latest !== null && previous !== null ? stats.latest - previous : null;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Audits"
          value={String(stats.total)}
          hint={stats.total === 0 ? "No scans yet" : "All time"}
          icon={Radar}
        />
        <StatCard
          label="Latest score"
          value={stats.latest === null ? "—" : stats.latest.toFixed(1)}
          hint={
            delta === null
              ? "Run another to compare"
              : delta >= 0
                ? `Up ${delta.toFixed(1)} vs previous`
                : `Down ${Math.abs(delta).toFixed(1)} vs previous`
          }
          icon={delta !== null && delta < 0 ? TrendingDown : TrendingUp}
          tone={stats.latest === null ? "text-white" : scoreColor(stats.latest)}
        />
        <StatCard
          label="Average"
          value={stats.average === null ? "—" : stats.average.toFixed(1)}
          hint="Across saved audits"
          icon={Gauge}
          tone={stats.average === null ? "text-white" : scoreColor(stats.average)}
        />
        <StatCard
          label="Open fixes"
          value={String(stats.fixes)}
          hint="From your latest audits"
          icon={Wrench}
          tone={stats.fixes > 0 ? "text-amber-300" : "text-emerald-300"}
        />
      </div>

      {loading && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          Loading your scans…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {!loading && !error && audits.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
          <Radar size={28} className="mx-auto text-amber-400" />
          <h2 className="mt-4 text-lg font-semibold text-white">No audits yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
            Run your first audit and it will appear here with a score trend, category breakdown and
            the fixes worth doing first.
          </p>
          <Link
            href="/#audit"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
          >
            Run a free audit
            <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {!loading && !error && audits.length > 0 && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Score trend</h2>
                <span className="text-xs text-slate-500">Last {Math.min(audits.length, 20)} scans</span>
              </div>
              <div className="mt-3">
                <TrendChart audits={audits} />
              </div>
            </section>

            <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
              <h2 className="text-sm font-semibold text-white">Categories at risk</h2>
              <p className="mt-1 text-xs text-slate-500">Lowest averages across your audits</p>
              <div className="mt-4">
                <RiskCategories audits={audits} />
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Recent audits</h2>
              <Link
                href="/dashboard/audits"
                className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200"
              >
                View all
                <ArrowRight size={13} />
              </Link>
            </div>

            <ul className="mt-4 divide-y divide-white/[0.06]">
              {audits.slice(0, 5).map((audit) => (
                <li key={audit.id}>
                  <Link
                    href={`/dashboard/audits/${audit.id}`}
                    className="group flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-200 group-hover:text-white">
                        {audit.hostname}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {formatDate(audit.createdAt)}
                        {audit.fixCount > 0 && ` · ${audit.fixCount} fix${audit.fixCount === 1 ? "" : "es"}`}
                        {audit.source === "api" && " · API"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`text-sm font-bold ${scoreColor(audit.overallScore)}`}>
                        {audit.overallScore.toFixed(1)}
                      </span>
                      <ArrowUpRight size={15} className="text-slate-600 group-hover:text-slate-300" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
