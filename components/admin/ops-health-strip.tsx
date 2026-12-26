"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  AlertCircle,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useAdminSession } from "@/components/admin/admin-shell";
import {
  parseOpsHealthResponse,
  type HealthStatus,
  type OpsHealth,
} from "@/lib/admin/health-types";

type HealthFetchResult =
  | { ok: true; health: OpsHealth }
  | { ok: false; kind: "unauthorized" | "error"; message: string };

async function fetchHealth(): Promise<HealthFetchResult> {
  try {
    const response = await fetch("/api/admin/health", {
      cache: "no-store",
      credentials: "same-origin",
    });
    const payload: unknown = await response.json().catch(() => ({}));

    if (response.ok) {
      const health = parseOpsHealthResponse(payload);
      if (health) return { ok: true, health };
      return {
        ok: false,
        kind: "error",
        message: "The health check returned an unexpected response.",
      };
    }
    if (response.status === 401) {
      return {
        ok: false,
        kind: "unauthorized",
        message: "Your admin session expired. Unlock again to continue.",
      };
    }
    const error =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
    return {
      ok: false,
      kind: "error",
      message:
        typeof error === "string" && error
          ? error
          : "Couldn't load ops health right now. Try again in a moment.",
    };
  } catch {
    return {
      ok: false,
      kind: "error",
      message: "Couldn't reach the admin service. Check your connection and try again.",
    };
  }
}

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const clockFormatter = new Intl.DateTimeFormat(undefined, {
  timeStyle: "medium",
});

function formatTime(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "unknown time" : timeFormatter.format(date);
}

function formatClock(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "unknown" : clockFormatter.format(date);
}

const TONE: Record<HealthStatus, { dot: string; badge: string; label: string }> = {
  ok: {
    dot: "bg-emerald-400",
    badge: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    label: "OK",
  },
  degraded: {
    dot: "bg-rose-400",
    badge: "border-rose-400/25 bg-rose-400/10 text-rose-200",
    label: "Degraded",
  },
  unconfigured: {
    dot: "bg-slate-500",
    badge: "border-white/10 bg-white/[0.04] text-slate-400",
    label: "Not configured",
  },
};

function redisDetail(health: OpsHealth): string {
  if (health.redis.status === "ok") {
    return health.redis.latencyMs !== null
      ? `PING answered in ${health.redis.latencyMs} ms · shared quota`
      : "PING answered · shared quota";
  }
  if (health.redis.status === "degraded") {
    return "Ping failed · quota falls back to per-instance memory";
  }
  return "Upstash env missing · quota uses per-instance memory";
}

function webhookDetail(health: OpsHealth): string {
  if (!health.webhook.signingConfigured) {
    return "Signing secret missing · paid webhooks rejected";
  }
  const last =
    health.webhook.lastEventAt !== null
      ? `last event ${formatTime(health.webhook.lastEventAt)}${
          health.webhook.lastEventStatus ? ` (${health.webhook.lastEventStatus})` : ""
        }`
      : "no webhook events stored yet";
  if (health.webhook.status === "degraded") {
    const reason =
      health.firestore.status === "unconfigured"
        ? "event store unavailable"
        : "event store read failed";
    return `Signing configured · ${reason} · ${last}`;
  }
  return `Signing configured · ${last}`;
}

function firestoreDetail(health: OpsHealth): string {
  if (health.firestore.status === "ok") return "Admin SDK reachable";
  if (health.firestore.status === "degraded") return "Latest webhook event read failed";
  return "Firebase Admin env missing";
}

function HealthChip({
  icon: Icon,
  label,
  status,
  detail,
}: {
  icon: typeof Activity;
  label: string;
  status: HealthStatus;
  detail: string;
}) {
  const tone = TONE[status];
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/20 text-slate-300">
        <Icon size={14} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-100">{label}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${tone.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
            {status === "ok" ? "OK" : status === "degraded" ? "Degraded" : "Unconfigured"}
          </span>
        </div>
        <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-500">
          {detail}
        </p>
      </div>
    </div>
  );
}

/**
 * Compact ops telemetry for `/admin`: Redis ping, Lemon Squeezy webhook
 * configuration/last event and Firestore status from `GET /api/admin/health`.
 * Only status labels are shown; no secrets ever reach the browser.
 */
export function OpsHealthStrip() {
  const { lock } = useAdminSession();
  const [health, setHealth] = useState<OpsHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await fetchHealth();
      if (!active) return;

      if (!result.ok) {
        if (result.kind === "unauthorized") {
          lock(result.message);
          return;
        }
        setLoading(false);
        setError(result.message);
        return;
      }

      setHealth(result.health);
      setError("");
      setLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [reloadKey, lock]);

  function refresh() {
    if (loading) return;
    setLoading(true);
    setError("");
    setReloadKey((value) => value + 1);
  }

  return (
    <section
      aria-label="Ops health"
      className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
          <ShieldCheck size={14} className="text-emerald-400" aria-hidden="true" />
          Ops health
          {health && (
            <span className="font-normal normal-case tracking-normal text-slate-600">
              checked {formatClock(health.checkedAt)}
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh ops health"
          className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={12}
            className={loading ? "animate-spin" : ""}
            aria-hidden="true"
          />
          {loading ? "Checking…" : "Refresh"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-1.5 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-xs leading-relaxed text-rose-200"
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {health ? (
        <div className="mt-3 grid gap-2.5 md:grid-cols-3">
          <HealthChip
            icon={Activity}
            label="Upstash Redis"
            status={health.redis.status}
            detail={redisDetail(health)}
          />
          <HealthChip
            icon={Zap}
            label="Lemon Squeezy webhook"
            status={health.webhook.status}
            detail={webhookDetail(health)}
          />
          <HealthChip
            icon={Database}
            label="Firestore"
            status={health.firestore.status}
            detail={firestoreDetail(health)}
          />
        </div>
      ) : loading && !error ? (
        <div
          role="status"
          className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-xs text-slate-400"
        >
          <Loader2 size={13} className="animate-spin text-amber-400" aria-hidden="true" />
          Checking Redis, webhook and Firestore…
        </div>
      ) : null}
    </section>
  );
}
