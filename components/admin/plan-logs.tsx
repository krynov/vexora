"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Ticket,
  X,
} from "lucide-react";
import { useAdminSession } from "@/components/admin/admin-shell";
import {
  parsePlanAuditLog,
  type PlanAuditLog,
} from "@/lib/plans/audit-log";
import { auditCsvFilename, planAuditLogsToCsv } from "@/lib/plans/audit-csv";
import {
  EMPTY_AUDIT_FILTERS,
  auditLogFilterOptions,
  countActiveAuditFilters,
  filterPlanAuditLogs,
  type AuditLogFilters,
} from "@/lib/plans/audit-filters";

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
  if (plan === "growth") return "Standard";
  if (plan === "pro") return "Pro";
  return plan;
}

function providerLabel(provider: string): string {
  switch (provider) {
    case "kelviq":
      return "Kelviq";
    case "lemonsqueezy":
      return "Lemon Squeezy";
    case "manual":
      return "Manual / local transfer";
    case "crypto":
      return "Crypto transfer";
    case "none":
      return "No billing provider";
    default:
      return provider ? provider.replace(/_/g, " ") : "—";
  }
}

function sourceLabel(source: string): string {
  switch (source) {
    case "kelviq_webhook":
      return "Kelviq webhook";
    case "lemonsqueezy_webhook":
      return "Lemon Squeezy webhook";
    case "admin_plans":
      return "Admin plans";
    case "admin_api":
      return "Admin API";
    case "admin_session":
      return "Admin session";
    default:
      return source ? source.replace(/_/g, " ") : "—";
  }
}

function actorLabel(actor: string): string {
  switch (actor) {
    case "kelviq_webhook":
      return "Kelviq webhook";
    case "lemonsqueezy":
    case "lemonsqueezy_webhook":
      return "Lemon Squeezy webhook";
    default:
      return actor ? actor.replace(/_/g, " ") : "—";
  }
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
                <span className="text-slate-400">
                  {providerLabel(log.after.billingProvider)}
                </span>
              </span>
              <span>
                Source <span className="text-slate-400">{sourceLabel(log.source)}</span>
              </span>
              <span>
                Actor <span className="text-slate-400">{actorLabel(log.actor)}</span>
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

interface AuditFiltersBarProps {
  filters: AuditLogFilters;
  onChange: (next: AuditLogFilters) => void;
  actions: readonly string[];
  sources: readonly string[];
  activeCount: number;
}

const FILTER_INPUT_CLASS =
  "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20";

function AuditFiltersBar({
  filters,
  onChange,
  actions,
  sources,
  activeCount,
}: AuditFiltersBarProps) {
  const idPrefix = useId();

  function patch(update: Partial<AuditLogFilters>) {
    onChange({ ...filters, ...update });
  }

  // Keep a previously chosen value selectable even if this page of logs
  // doesn't contain it (for example after a refresh).
  const actionOptions = filters.action && !actions.includes(filters.action)
    ? [filters.action, ...actions]
    : actions;
  const sourceOptions = filters.source && !sources.includes(filters.source)
    ? [filters.source, ...sources]
    : sources;

  return (
    <div
      role="search"
      aria-label="Filter audit logs"
      className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3"
    >
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label
            htmlFor={`${idPrefix}-query`}
            className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
          >
            Search
          </label>
          <div className="relative mt-1">
            <Search
              size={12}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              id={`${idPrefix}-query`}
              type="search"
              value={filters.query}
              onChange={(event) => patch({ query: event.target.value })}
              placeholder="uid, ticket ref, action, note, event id…"
              className={`${FILTER_INPUT_CLASS} pl-7`}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-action`}
            className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
          >
            Action
          </label>
          <select
            id={`${idPrefix}-action`}
            value={filters.action}
            onChange={(event) => patch({ action: event.target.value })}
            className={`${FILTER_INPUT_CLASS} mt-1`}
          >
            <option value="" className="bg-[#0d1117] text-white">
              All actions
            </option>
            {actionOptions.map((action) => (
              <option key={action} value={action} className="bg-[#0d1117] text-white">
                {actionLabel(action)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-plan`}
            className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
          >
            Plan
          </label>
          <select
            id={`${idPrefix}-plan`}
            value={filters.plan}
            onChange={(event) =>
              patch({ plan: event.target.value as AuditLogFilters["plan"] })
            }
            className={`${FILTER_INPUT_CLASS} mt-1`}
          >
            <option value="" className="bg-[#0d1117] text-white">
              All plans
            </option>
            <option value="free" className="bg-[#0d1117] text-white">
              Free
            </option>
            <option value="growth" className="bg-[#0d1117] text-white">
              Standard
            </option>
            <option value="pro" className="bg-[#0d1117] text-white">
              Pro
            </option>
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-source`}
            className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
          >
            Source
          </label>
          <select
            id={`${idPrefix}-source`}
            value={filters.source}
            onChange={(event) => patch({ source: event.target.value })}
            className={`${FILTER_INPUT_CLASS} mt-1`}
          >
            <option value="" className="bg-[#0d1117] text-white">
              All sources
            </option>
            {sourceOptions.map((source) => (
              <option key={source} value={source} className="bg-[#0d1117] text-white">
                {sourceLabel(source)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`${idPrefix}-from`}
              className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
            >
              From (UTC)
            </label>
            <input
              id={`${idPrefix}-from`}
              type="date"
              value={filters.from}
              onChange={(event) => patch({ from: event.target.value })}
              className={`${FILTER_INPUT_CLASS} mt-1`}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-to`}
              className="block text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500"
            >
              To (UTC)
            </label>
            <input
              id={`${idPrefix}-to`}
              type="date"
              value={filters.to}
              onChange={(event) => patch({ to: event.target.value })}
              className={`${FILTER_INPUT_CLASS} mt-1`}
            />
          </div>
        </div>
      </div>

      {activeCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Filter size={11} aria-hidden="true" />
            {activeCount} filter{activeCount === 1 ? "" : "s"} active
          </span>
          <button
            type="button"
            onClick={() => onChange(EMPTY_AUDIT_FILTERS)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X size={11} aria-hidden="true" />
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}

interface PlanAuditLogsPanelProps {
  limit: number;
  title: string;
  description: string;
  /** Change this value from a parent (for example after a save) to reload. */
  reloadKey?: number;
  /** Show the filter bar and CSV export (used on `/admin/audit`). */
  filterable?: boolean;
}

export function PlanAuditLogsPanel({
  limit,
  title,
  description,
  reloadKey = 0,
  filterable = false,
}: PlanAuditLogsPanelProps) {
  const { lock } = useAdminSession();
  const [logs, setLogs] = useState<PlanAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<AuditLogFilters>(EMPTY_AUDIT_FILTERS);

  const visibleLogs = useMemo(
    () => (filterable ? filterPlanAuditLogs(logs, filters) : logs),
    [filterable, logs, filters]
  );
  const filterOptions = useMemo(() => auditLogFilterOptions(logs), [logs]);
  const activeFilterCount = filterable ? countActiveAuditFilters(filters) : 0;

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

  function handleExportCsv() {
    if (visibleLogs.length === 0) return;
    const csv = planAuditLogsToCsv(visibleLogs);
    // Prefix a UTF-8 BOM so Excel opens the file with the right encoding.
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = auditCsvFilename();
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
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
                {filterable && activeFilterCount > 0
                  ? `${visibleLogs.length} of ${logs.length}`
                  : logs.length}
              </span>
            )}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
            {description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filterable && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || visibleLogs.length === 0}
              title="Download the currently filtered rows as CSV"
              className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/15 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={13} aria-hidden="true" />
              Export CSV
              {!loading && visibleLogs.length > 0 && (
                <span className="tabular-nums text-amber-300/70">({visibleLogs.length})</span>
              )}
            </button>
          )}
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
      </div>

      {filterable && (
        <AuditFiltersBar
          filters={filters}
          onChange={setFilters}
          actions={filterOptions.actions}
          sources={filterOptions.sources}
          activeCount={activeFilterCount}
        />
      )}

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
      ) : visibleLogs.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
          <Filter size={22} className="mx-auto text-slate-500" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-200">
            No audit logs match these filters
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
            {logs.length} loaded {logs.length === 1 ? "entry doesn't" : "entries don't"} match
            the current search and filters. Clear them to see everything again.
          </p>
          <button
            type="button"
            onClick={() => setFilters(EMPTY_AUDIT_FILTERS)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X size={12} aria-hidden="true" />
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-5">
          <PlanAuditLogEntries logs={visibleLogs} />
        </div>
      )}
    </section>
  );
}
