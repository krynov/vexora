"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  RefreshCw,
  ScrollText,
  Ticket,
} from "lucide-react";
import { useAdminSession } from "@/components/admin/admin-shell";
import {
  parsePlanAuditLog,
  type PlanAuditLog,
} from "@/lib/plans/audit-log";

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const expiryFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const ACTION_BADGE: Record<string, string> = {
  extend: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  assign: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  renew: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  change: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  downgrade: "border-rose-400/25 bg-rose-400/10 text-rose-200",
  webhook: "border-violet-400/25 bg-violet-400/10 text-violet-200",
};

const ACTION_LABEL: Record<string, string> = {
  extend: "Extended",
  assign: "Assigned",
  renew: "Renewed",
  change: "Changed",
  downgrade: "Downgraded",
  webhook: "Webhook",
};

function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "Unknown time" : timestampFormatter.format(date);
}

function formatExpiry(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "—" : expiryFormatter.format(date);
}

function planLabel(plan: string): string {
  if (plan === "free") return "Free";
  if (plan === "growth") return "Growth";
  if (plan === "pro") return "Pro";
  return plan;
}

function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action.replace(/[_-]+/g, " ");
}

export function parsePlanAuditLogsResponse(value: unknown): PlanAuditLog[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const raw = (value as { auditLogs?: unknown }).auditLogs;
  if (!Array.isArray(raw)) return [];

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
      const record = entry as Record<string, unknown>;
      const id = typeof record.id === "string" ? record.id : "";
      return parsePlanAuditLog(id, record);
    })
    .filter((log): log is PlanAuditLog => log !== null)
    .sort((a, b) => b.createdAt - a.createdAt);
}

type LogsFetchResult =
  | { ok: true; logs: PlanAuditLog[] }
  | { ok: false; kind: "unauthorized" | "error"; message: string };

async function fetchPlanLogs(limit: number): Promise<LogsFetchResult> {
  try {
    const response = await fetch(`/api/admin/plans?limit=${encodeURIComponent(String(limit))}`, {
      cache: "no-store",
      credentials: "same-origin",
    });
    const payload: unknown = await response.json().catch(() => ({}));

    if (response.ok) {
      return { ok: true, logs: parsePlanAuditLogsResponse(payload) };
    }
    if (response.status === 401) {
      return {
        ok: false,
        kind: "unauthorized",
        message: "Your admin session expired. Unlock again to continue.",
      };
    }
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
    return {
      ok: false,
      kind: "error",
      message:
        typeof message === "string" && message
          ? message
          : "Couldn't load plan audit logs right now. Try again in a moment.",
    };
  } catch {
    return {
      ok: false,
      kind: "error",
      message: "Couldn't reach the admin service. Check your connection and try again.",
    };
  }
}

export function PlanAuditLogEntries({ logs }: { logs: readonly PlanAuditLog[] }) {
  return (
    <ul className="space-y-3">
      {logs.map((log) => {
        const actionClass =
          ACTION_BADGE[log.action] ?? "border-white/10 bg-white/[0.04] text-slate-300";
        const planChanged = log.before.plan !== log.after.plan;
        return (
          <li
            key={log.id}
            className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] ${actionClass}`}
                >
                  {actionLabel(log.action)}
                </span>
                <span className="break-all font-mono text-xs font-medium text-slate-200">
                  {log.uid}
                </span>
                {log.ticketRef && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/20 bg-amber-400/[0.07] px-2 py-0.5 font-mono text-[10px] text-amber-200">
                    <Ticket size={11} aria-hidden="true" />
                    {log.ticketRef}
                  </span>
                )}
              </div>
              <time
                dateTime={new Date(log.createdAt).toISOString()}
                className="shrink-0 text-[11px] text-slate-500"
              >
                {formatTimestamp(log.createdAt)}
              </time>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
              <span className="text-slate-500">Plan</span>
              {planChanged && (
                <>
                  <span>{planLabel(log.before.plan)}</span>
                  <ArrowRight size={12} className="text-slate-600" aria-hidden="true" />
                </>
              )}
              <span className="font-medium text-white">{planLabel(log.after.plan)}</span>
              {log.after.plan !== "free" && log.after.planExpiresAt && (
                <span className="text-slate-500">
                  · until {formatExpiry(log.after.planExpiresAt)}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span>
                Provider{" "}
                <span className="text-slate-400">{log.after.billingProvider}</span>
              </span>
              <span>
                Source <span className="text-slate-400">{log.source || "—"}</span>
              </span>
              <span>
                Actor <span className="text-slate-400">{log.actor || "—"}</span>
              </span>
              {log.eventId && (
                <span className="break-all">
                  Event <span className="font-mono text-slate-400">{log.eventId}</span>
                </span>
              )}
              <span className="font-mono text-slate-600">#{log.id}</span>
            </div>

            {log.note && (
              <p className="mt-2.5 whitespace-pre-wrap break-words rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2 text-xs leading-relaxed text-slate-300">
                {log.note}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface PlanAuditLogsPanelProps {
  limit: number;
  title: string;
  description: string;
  /** Change this value from a parent (for example after a save) to reload. */
  reloadKey?: number;
}

export function PlanAuditLogsPanel({
  limit,
  title,
  description,
  reloadKey = 0,
}: PlanAuditLogsPanelProps) {
  const { lock } = useAdminSession();
  const [logs, setLogs] = useState<PlanAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await fetchPlanLogs(limit);
      if (!active) return;

      if (!result.ok && result.kind === "unauthorized") {
        lock(result.message);
        return;
      }

      setLoading(false);
      setRefreshing(false);
      if (result.ok) {
        setLogs(result.logs);
        setError("");
      } else {
        setError(result.message);
      }
    })();

    return () => {
      active = false;
    };
  }, [limit, reloadKey, manualRefresh, lock]);

  function handleRefresh() {
    if (loading || refreshing) return;
    setRefreshing(true);
    setError("");
    setManualRefresh((value) => value + 1);
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <ScrollText size={16} className="text-amber-400" aria-hidden="true" />
            {title}
            {!loading && (
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-300">
                {logs.length}
              </span>
            )}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
            {description}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || refreshing}
          className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={13}
            className={loading || refreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          {loading || refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200"
        >
          <span className="flex items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="rounded-md border border-rose-400/25 px-2.5 py-1 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-400/10 disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div
          role="status"
          className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 px-4 py-8 text-xs text-slate-400"
        >
          <Loader2 size={14} className="animate-spin text-amber-400" aria-hidden="true" />
          Loading plan audit logs…
        </div>
      ) : logs.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
          <ScrollText size={22} className="mx-auto text-slate-500" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-200">
            No plan changes recorded yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
            Manual assignments, extensions and webhook-driven changes will appear here
            newest first.
          </p>
        </div>
      ) : (
        <div className="mt-5">
          <PlanAuditLogEntries logs={logs} />
        </div>
      )}
    </section>
  );
}
