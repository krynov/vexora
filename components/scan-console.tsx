"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import {
  SCAN_STAGES,
  formatScanElapsed,
  scanTargetLabel,
} from "@/lib/audit/scan-stages";

interface ScanConsoleProps {
  /** URLs/domains currently being scanned (one for audit, two for battle). */
  targets: string[];
  variant?: "audit" | "battle";
  className?: string;
}

const STAGE_INTERVAL_MS = 1600;

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function getServerReducedMotion(): boolean {
  return false;
}

/**
 * Live scan telemetry shown while the real audit request is in flight. Stages
 * advance on a fixed cadence as visual progress only; results and scores still
 * come exclusively from the API response.
 */
export function ScanConsole({ targets, variant = "audit", className }: ScanConsoleProps) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion
  );
  const [stageIndex, setStageIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      setStageIndex((current) => (current + 1) % SCAN_STAGES.length);
    }, STAGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  useEffect(() => {
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const activeStage = reducedMotion ? 0 : stageIndex;
  const stage = SCAN_STAGES[activeStage];
  const telemetryPrefix = variant === "battle" ? "GET / x2" : "GET /";
  const cleanTargets = targets.map((target) => target.trim()).filter(Boolean);
  const shownTargets = cleanTargets.length > 0 ? cleanTargets : ["target"];
  const title = variant === "battle" ? "Dual live scan" : "Live audit";

  return (
    <section
      aria-label={variant === "battle" ? "Live dual audit in progress" : "Live audit in progress"}
      aria-busy="true"
      className={`rounded-2xl border border-white/10 bg-zinc-900/70 p-5 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-6 ${className ?? ""}`}
    >
      <p className="sr-only">
        Audit in progress for {shownTargets.map(scanTargetLabel).join(" and ")}. Results will
        appear when the live response returns.
      </p>

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
            <span className="ux-eq" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            {title}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {shownTargets.map((target) => (
              <span
                key={target}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-black/30 px-2.5 py-1"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-amber-400 motion-reduce:animate-none"
                />
                <span className="truncate font-mono text-[11px] text-slate-200">
                  {scanTargetLabel(target)}
                </span>
              </span>
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p
            aria-hidden="true"
            className="font-mono text-sm tabular-nums leading-5 text-slate-200"
          >
            {formatScanElapsed(elapsedSeconds)}
          </p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-slate-500">
            elapsed
          </p>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="relative mt-4 h-1 overflow-hidden rounded-full bg-white/[0.06]"
      >
        <span className="ux-scanbar absolute left-0 top-0 block h-full rounded-full" />
        {["25%", "50%", "75%"].map((left) => (
          <span
            key={left}
            className="absolute top-0 h-full w-px bg-[#0A0E14]/80"
            style={{ left }}
          />
        ))}
      </div>

      <ul className="mt-4 space-y-1">
        {SCAN_STAGES.map((item, index) => {
          const state =
            index === activeStage ? "active" : index < activeStage ? "done" : "pending";
          return (
            <li
              key={item.label}
              aria-current={state === "active" ? "step" : undefined}
              className={`flex h-7 items-center justify-between gap-3 rounded-md px-2 text-[13px] transition-colors duration-200 ${
                state === "active"
                  ? "bg-white/[0.04] text-white"
                  : state === "done"
                    ? "text-slate-300"
                    : "text-slate-500"
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-4 w-4 shrink-0 items-center justify-center"
                >
                  {state === "done" ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : state === "active" ? (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-amber-400/50 motion-safe:animate-ping motion-reduce:hidden" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber-400" />
                    </span>
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full border border-white/20" />
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              <span
                className={`shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] ${
                  state === "active"
                    ? "text-amber-300/90"
                    : state === "done"
                      ? "text-emerald-400/70"
                      : "text-slate-600"
                }`}
              >
                {state === "active" ? "checking" : state === "done" ? "done" : "queued"}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 border-t border-white/[0.06] pt-3">
        <p className="truncate font-mono text-[11px] leading-5 text-slate-500">
          {telemetryPrefix} -&gt; {stage.telemetry}
        </p>
      </div>
    </section>
  );
}
