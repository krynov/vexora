"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark, Calendar, FileText, ShieldCheck, Trash2 } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { formatDate } from "@/lib/report/format";
import { useSession } from "@/components/use-session";
import {
  clearSavedReports,
  getSavedReportsSnapshot,
  getServerSavedReportsSnapshot,
  listSavedReportsFrom,
  removeSavedReport,
  subscribeSavedReports,
} from "@/lib/report/store";
import { clearReportsFromCloud, removeReportFromCloud } from "@/lib/report/cloud";
import { useCloudStatus } from "@/components/use-cloud-status";

const subscribeNothing = () => () => {};
const getHydrated = () => true;
const getServerHydrated = () => false;

function scoreColor(score: number): string {
  if (score >= 8) return "text-emerald-300";
  if (score >= 5) return "text-amber-300";
  return "text-rose-300";
}

export default function SavedReportsPage() {
  const { session } = useSession();
  const cloudStatus = useCloudStatus();
  const synced = Boolean(session) && cloudStatus === "synced";
  const syncUnavailable = Boolean(session) && cloudStatus === "unavailable";
  const rawReports = useSyncExternalStore(
    subscribeSavedReports,
    getSavedReportsSnapshot,
    getServerSavedReportsSnapshot
  );
  const hydrated = useSyncExternalStore(subscribeNothing, getHydrated, getServerHydrated);
  const reports = useMemo(() => listSavedReportsFrom(rawReports), [rawReports]);

  function handleRemove(id: string) {
    removeSavedReport(id);
    void removeReportFromCloud(id);
  }

  function handleClear() {
    clearSavedReports();
    void clearReportsFromCloud();
  }

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
              <Bookmark size={13} />
              {synced ? "Synced to your account" : "Saved on this device"}
            </p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">Saved reports</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
              {synced
                ? "Reports are cached in this browser and mirrored to your account, so they follow you to another device. Export a PDF, JSON or Markdown copy any time."
                : syncUnavailable
                  ? "Reports are saved in this browser. Account sync isn't available right now, so they will stay on this device until cloud storage is enabled."
                  : session
                    ? "Reports are saved in this browser and will sync to your account once cloud storage finishes connecting."
                    : "Reports are stored in this browser only. Sign in to sync them to your account, or export a PDF, JSON or Markdown copy to keep them permanently."}
            </p>
          </div>
          {hydrated && reports.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
            >
              <Trash2 size={14} />
              Clear all
            </button>
          )}
        </div>

        {!hydrated && (
          <div className="mt-10 h-40 animate-pulse rounded-2xl border border-white/10 bg-white/[0.02]" />
        )}

        {hydrated && reports.length === 0 && (
          <div className="mt-10 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
            <ShieldCheck size={30} className="mx-auto text-amber-400" />
            <h2 className="mt-4 text-lg font-semibold text-white">No saved reports yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-400">
              Run an audit and press <span className="text-slate-200">Save report</span>. It will
              show up here with its full findings.
            </p>
            <Link
              href="/#audit"
              className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
            >
              Run a free audit
              <ArrowRight size={15} />
            </Link>
          </div>
        )}

        {hydrated && reports.length > 0 && (
          <ul className="mt-10 space-y-3">
            {reports.map((report) => (
              <li
                key={report.id}
                className="flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-white">
                      {report.result.hostname}
                    </h2>
                    <span className={`text-sm font-bold ${scoreColor(report.result.overallScore)}`}>
                      {report.result.overallScore.toFixed(1)}/10
                    </span>
                    {report.result.fixes.length > 0 && (
                      <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                        {report.result.fixes.length} priority fix
                        {report.result.fixes.length === 1 ? "" : "es"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-400">{report.result.finalUrl}</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Calendar size={12} />
                    Saved {formatDate(report.savedAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/audit?saved=${encodeURIComponent(report.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3.5 py-2 text-xs font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
                  >
                    <FileText size={14} />
                    Open report
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemove(report.id)}
                    aria-label={`Delete saved report for ${report.result.hostname}`}
                    className="inline-flex items-center justify-center rounded-md border border-white/10 bg-white/[0.03] p-2 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
