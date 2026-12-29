"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ExternalLink,
  Fingerprint,
  Minus,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { LogoMark } from "@/components/logo";
import {
  decodeShare,
  encodeShare,
  readShareHash,
  readShareTrackingId,
  type SharedDelta,
  type SharedReport,
} from "@/lib/report/share";

function scoreColour(score: number): string {
  return score >= 8 ? "text-emerald-400" : score >= 5 ? "text-amber-400" : "text-rose-400";
}

function barColour(score: number): string {
  return score >= 8 ? "bg-emerald-400" : score >= 5 ? "bg-amber-400" : "bg-rose-400";
}

function subscribeLocation(callback: () => void): () => void {
  window.addEventListener("hashchange", callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("popstate", callback);
  };
}

function getLocationSnapshot(): string {
  return `${window.location.search}${window.location.hash}`;
}

function getServerLocationSnapshot(): string {
  return "";
}

// Stable no-op subscription so hydration can be read without an effect.
const subscribeNothing = () => () => {};
const getHydrated = () => true;
const getServerHydrated = () => false;

type LookupStatus = "loading" | "verified" | "invalid" | "missing" | "unavailable";

interface TrackingLookup {
  tid: string;
  status: LookupStatus;
  payload: SharedReport | null;
}

function DeltaPanel({ delta }: { delta: SharedDelta }) {
  const baseline = delta.b === 1;
  const changed = delta.c === 1;
  const deltaLabel = baseline
    ? "Baseline"
    : delta.sd === 0
      ? "0.0"
      : `${delta.sd > 0 ? "+" : ""}${delta.sd.toFixed(1)}`;
  const tone = baseline || delta.sd === 0
    ? "text-slate-300"
    : delta.sd > 0
      ? "text-emerald-300"
      : "text-rose-300";
  const Icon = baseline || delta.sd === 0 ? Minus : delta.sd > 0 ? TrendingUp : TrendingDown;

  return (
    <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-6">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
        <Icon size={15} className={tone} />
        Snapshot delta
      </h2>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className={`text-2xl font-bold tabular-nums ${tone}`}>{deltaLabel}</span>
        <span className="text-xs text-slate-400">
          {baseline
            ? "First tracked snapshot for this host — nothing to compare yet."
            : changed
              ? "Drift detected against the previous audit snapshot."
              : "No drift: scored checks match the previous snapshot."}
        </span>
      </div>
      {!baseline && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
          <span>
            <span className="font-semibold text-slate-200">{delta.ad}</span> new issue
            {delta.ad === 1 ? "" : "s"}
          </span>
          <span>
            <span className="font-semibold text-slate-200">{delta.rs}</span> resolved
          </span>
        </div>
      )}
      {delta.s && <p className="mt-3 text-xs leading-relaxed text-slate-400">{delta.s}</p>}
    </div>
  );
}

export default function SharePage() {
  // The payload travels in the URL hash, and an optional `?tid=` lets the
  // server verify + resolve the same payload. useSyncExternalStore keeps the
  // server render empty and follows in-page hash/query changes.
  const location = useSyncExternalStore(
    subscribeLocation,
    getLocationSnapshot,
    getServerLocationSnapshot
  );
  const hydrated = useSyncExternalStore(subscribeNothing, getHydrated, getServerHydrated);
  const hashPayload = useMemo(() => readShareHash(location), [location]);
  const trackingId = useMemo(() => readShareTrackingId(location), [location]);
  const [lookup, setLookup] = useState<TrackingLookup>({
    tid: "",
    status: "loading",
    payload: null,
  });

  useEffect(() => {
    if (!trackingId) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(
          `/api/report/track?id=${encodeURIComponent(trackingId)}`,
          { cache: "no-store" }
        );
        const data = (await response.json().catch(() => ({}))) as {
          payload?: unknown;
        };
        if (!active) return;
        if (response.ok && data.payload && typeof data.payload === "object") {
          const payload = decodeShare(encodeShare(data.payload as SharedReport));
          if (payload) {
            setLookup({ tid: trackingId, status: "verified", payload });
            return;
          }
          setLookup({ tid: trackingId, status: "invalid", payload: null });
          return;
        }
        const status: LookupStatus =
          response.status === 404
            ? "missing"
            : response.status === 400
              ? "invalid"
              : "unavailable";
        setLookup({ tid: trackingId, status, payload: null });
      } catch {
        if (active) setLookup({ tid: trackingId, status: "unavailable", payload: null });
      }
    })();
    return () => {
      active = false;
    };
  }, [trackingId]);

  const currentLookup = trackingId && lookup.tid === trackingId ? lookup : null;
  const lookupStatus: LookupStatus | null = trackingId
    ? (currentLookup?.status ?? "loading")
    : null;
  // A verified server payload wins; while it loads (or if lookup failed) the
  // URL-fragment payload still renders so the link never dead-ends.
  const payload = currentLookup?.payload ?? hashPayload;

  const date = payload?.d ? new Date(payload.d) : null;
  const validDate = date && !Number.isNaN(date.getTime());

  const lookupMessage =
    lookupStatus === "invalid"
      ? "That tracking ID isn't valid. The link's own scorecard is shown instead."
      : lookupStatus === "missing"
        ? "No saved scorecard was found for that tracking ID. The link's own scorecard is shown instead."
        : "Couldn't verify the tracking ID right now. The link's own scorecard is shown instead.";

  return (
    <main id="main-content" className="min-h-screen bg-[#0A0E14] px-4 py-12 text-[#E7E9EE] sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(ellipse_at_top,_rgba(240,180,41,0.08),_transparent_65%)]"
      />
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
          </Link>
          <Link
            href="/#audit"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-white"
          >
            Audit your site
            <ArrowRight size={13} />
          </Link>
        </div>

        {!hydrated && (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
            Reading the shared scorecard…
          </div>
        )}

        {hydrated && payload === null && lookupStatus === "loading" && (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-400">
            Verifying tracking ID and loading the shared scorecard…
          </div>
        )}

        {hydrated && payload === null && lookupStatus !== "loading" && (
          <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.05] p-8 text-center">
            <p className="text-sm font-semibold text-rose-200">
              {trackingId ? "This tracking ID couldn't be resolved" : "This share link is incomplete"}
            </p>
            <p className="mt-2 text-sm text-slate-400">
              {trackingId
                ? lookupStatus === "invalid"
                  ? "The tracking ID is malformed or its signature doesn't verify. Ask the sender for a fresh link."
                  : lookupStatus === "missing"
                    ? "No saved scorecard exists for that tracking ID. Ask the sender for a fresh link."
                    : "The tracking lookup is temporarily unavailable. Try again in a moment."
                : "The scorecard data is missing or was truncated. Ask the sender for a fresh link, or run your own audit."}
            </p>
            <Link
              href="/#audit"
              className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
            >
              Run a free audit
              <ArrowRight size={15} />
            </Link>
          </div>
        )}

        {payload && (
          <>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-2.5 py-1 text-[11px] font-medium text-amber-200">
                      <ShieldCheck size={12} />
                      Audited by Vexora
                    </p>
                    {lookupStatus === "verified" && trackingId && (
                      <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                        <Fingerprint size={12} />
                        Tracking ID verified
                      </p>
                    )}
                    {lookupStatus === "loading" && (
                      <p className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                        Verifying tracking ID…
                      </p>
                    )}
                  </div>
                  <h1 className="mt-3 truncate text-2xl font-bold text-white">{payload.h}</h1>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <ExternalLink size={11} />
                      {payload.u.replace(/^https?:\/\//, "").slice(0, 80)}
                    </span>
                    {validDate && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays size={11} />
                        {date.toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 items-baseline gap-1">
                  <span className={`text-5xl font-black ${scoreColour(payload.s)}`}>
                    {payload.s.toFixed(1)}
                  </span>
                  <span className="text-sm text-slate-500">/ 10</span>
                </div>
              </div>

              {lookupStatus && lookupStatus !== "verified" && lookupStatus !== "loading" && (
                <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                  {lookupMessage}
                </p>
              )}

              {payload.c.length > 0 && (
                <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                  {payload.c.map((category) => (
                    <div key={category.i} className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-medium text-slate-300">{category.t}</p>
                        <span className={`text-xs font-semibold ${scoreColour(category.s)}`}>
                          {category.s.toFixed(1)}
                        </span>
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5">
                        <div
                          className={`h-1 rounded-full ${barColour(category.s)}`}
                          style={{ width: `${category.s * 10}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(payload.sh || payload.dt) && (
                <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                  {payload.dt && (
                    <span>
                      Delta: {payload.dt.b === 1 ? "baseline snapshot" : payload.dt.c === 1 ? "drift detected" : "no drift"}
                    </span>
                  )}
                  {payload.sh && (
                    <span className="font-mono" title={payload.sh}>
                      snapshot {payload.sh.slice(0, 12)}
                    </span>
                  )}
                </p>
              )}
            </div>

            {payload.dt && <DeltaPanel delta={payload.dt} />}

            {payload.f.length > 0 && (
              <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-6">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Trophy size={15} className="text-amber-400" />
                  Highest-impact next steps
                </h2>
                <ol className="mt-3 space-y-2.5">
                  {payload.f.map((fix, index) => (
                    <li key={fix.t} className="flex gap-3">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-[10px] font-bold text-amber-300">
                        {index + 1}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-slate-200">{fix.t}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{fix.r}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="mt-6 flex flex-col items-center gap-2 text-center">
              <Link
                href={`/?url=${encodeURIComponent(payload.u)}#audit`}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                Audit your own site free
                <ArrowRight size={15} />
              </Link>
              <p className="text-[11px] text-slate-500">
                Scores come from live read-only checks at scan time. They are guidance, not a
                guarantee.
              </p>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
