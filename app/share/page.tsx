"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ExternalLink, ShieldCheck, Trophy } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { decodeShare, type SharedReport } from "@/lib/report/share";

function scoreColour(score: number): string {
  return score >= 8 ? "text-emerald-400" : score >= 5 ? "text-amber-400" : "text-rose-400";
}

function barColour(score: number): string {
  return score >= 8 ? "bg-emerald-400" : score >= 5 ? "bg-amber-400" : "bg-rose-400";
}

function readPayloadFromHash(hash: string): SharedReport | null {
  const clean = hash.replace(/^#/, "");
  const match = /(?:^|&)r=([^&]+)/.exec(clean);
  if (!match) return null;
  try {
    return decodeShare(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

function subscribeHash(callback: () => void): () => void {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function getHashSnapshot(): string {
  return window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

// Stable no-op subscription so hydration can be read without an effect.
const subscribeNothing = () => () => {};
const getHydrated = () => true;
const getServerHydrated = () => false;

export default function SharePage() {
  // The payload travels in the URL hash. useSyncExternalStore keeps the server
  // render empty and picks up the hash after hydration without a state-setting
  // effect (and follows in-page hash changes).
  const hash = useSyncExternalStore(subscribeHash, getHashSnapshot, getServerHashSnapshot);
  const hydrated = useSyncExternalStore(subscribeNothing, getHydrated, getServerHydrated);
  const payload = useMemo(() => readPayloadFromHash(hash), [hash]);

  const date = payload?.d ? new Date(payload.d) : null;
  const validDate = date && !Number.isNaN(date.getTime());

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

        {hydrated && payload === null && (
          <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.05] p-8 text-center">
            <p className="text-sm font-semibold text-rose-200">This share link is incomplete</p>
            <p className="mt-2 text-sm text-slate-400">
              The scorecard data is missing or was truncated. Ask the sender for a fresh link, or
              run your own audit.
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
                  <p className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-2.5 py-1 text-[11px] font-medium text-amber-200">
                    <ShieldCheck size={12} />
                    Audited by Vexora
                  </p>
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
            </div>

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
