"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Minus,
  XCircle,
} from "lucide-react";
import { useSession } from "@/components/use-session";
import { getMyAudit } from "@/lib/audit/history-client";
import type { AuditResult, CheckStatus } from "@/lib/audit/types";
import type { AuditSummary } from "@/lib/audit/history";

function scoreColor(score: number): string {
  if (score >= 8) return "text-emerald-300";
  if (score >= 5) return "text-amber-300";
  return "text-rose-300";
}

function gradeFor(score: number): string {
  if (score >= 9.5) return "A+";
  if (score >= 9) return "A";
  if (score >= 8) return "B";
  if (score >= 7) return "C";
  if (score >= 5) return "D";
  return "F";
}

function StatusIcon({ status }: { status: CheckStatus }) {
  if (status === "pass") return <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />;
  if (status === "fail") return <XCircle size={15} className="shrink-0 text-rose-400" />;
  if (status === "warn") return <Minus size={15} className="shrink-0 text-amber-400" />;
  return <Minus size={15} className="shrink-0 text-slate-500" />;
}

export default function DashboardAuditDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { session } = useSession();
  const uid = session?.uid ?? null;

  const requestKey = uid && id ? `${uid}:${id}` : "";

  // One state object stamped with the request key; the loading flag is derived
  // from it so the effect never sets state synchronously.
  const [loaded, setLoaded] = useState<{
    key: string;
    error: string;
    summary: AuditSummary | null;
    result: AuditResult | null;
  } | null>(null);

  useEffect(() => {
    if (!uid || !id) return;
    const key = `${uid}:${id}`;
    let active = true;

    void getMyAudit(uid, id)
      .then((data) => {
        if (!active) return;
        setLoaded({
          key,
          error: data ? "" : "That audit could not be found.",
          summary: data?.summary ?? null,
          result: data?.result ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setLoaded({
          key,
          error: "Couldn't load this audit. Check your connection and try again.",
          summary: null,
          result: null,
        });
      });

    return () => {
      active = false;
    };
  }, [uid, id]);

  const current = loaded && loaded.key === requestKey ? loaded : null;
  const loading = !requestKey || current === null;
  const error = current?.error ?? "";
  const summary = current?.summary ?? null;
  const result = current?.result ?? null;

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-400">
        <Loader2 size={16} className="animate-spin" />
        Loading audit…
      </div>
    );
  }

  if (error || !summary || !result) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/audits"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to audits
        </Link>
        <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
          {error || "Audit not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/audits"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft size={15} />
        Back to audits
      </Link>

      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-bold text-white">{summary.hostname}</h2>
            <p className="mt-1 truncate text-sm text-slate-400">{summary.url}</p>
            <p className="mt-1 text-xs text-slate-500">
              {new Date(summary.createdAt).toLocaleString()}
              {summary.source === "api" ? " · via API" : ""}
            </p>
          </div>
          <div className="text-right">
            <p className={`text-3xl font-bold ${scoreColor(summary.overallScore)}`}>
              {summary.overallScore.toFixed(1)}
              <span className="text-base font-medium text-slate-500">/10</span>
            </p>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Grade {gradeFor(summary.overallScore)}
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-white/10 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Failed checks</p>
            <p className="mt-1 text-lg font-bold text-rose-300">{summary.failCount}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Warnings</p>
            <p className="mt-1 text-lg font-bold text-amber-300">{summary.warnCount}</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-black/20 p-3">
            <p className="text-xs text-slate-500">Priority fixes</p>
            <p className="mt-1 text-lg font-bold text-white">{summary.fixCount}</p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold text-white">Categories</h3>
        <ul className="mt-4 space-y-2">
          {result.categories.map((category) => (
            <li key={category.id} className="rounded-lg border border-white/10 bg-black/20">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-200">
                    {category.title}
                  </span>
                  <span className="text-xs text-slate-500">
                    {category.score < 0 ? "—" : `${category.passed}/${category.total}`}
                  </span>
                  <span className={`text-sm font-bold ${scoreColor(category.score)}`}>
                    {category.score < 0 ? "—" : category.score.toFixed(1)}
                  </span>
                </summary>
                <ul className="space-y-2 border-t border-white/10 px-4 py-3">
                  {category.items.map((item) => (
                    <li key={item.label} className="flex items-start gap-2">
                      <StatusIcon status={item.status} />
                      <div className="min-w-0">
                        <p className="text-sm text-slate-300">{item.label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{item.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </section>

      {result.fixes.length > 0 && (
        <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold text-white">Priority fixes</h3>
          <ul className="mt-4 space-y-3">
            {result.fixes.map((fix) => (
              <li key={`${fix.categoryId}-${fix.title}`} className="rounded-lg border border-white/10 bg-black/20 p-4">
                <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  {fix.categoryLabel}
                </span>
                <p className="mt-2 text-sm font-medium text-slate-200">{fix.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{fix.recommendation}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
