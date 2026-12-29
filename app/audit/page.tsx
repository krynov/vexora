"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  Info,
  XCircle,
  Minus,
  ChevronDown,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
import type { AuditResult, CheckStatus } from "@/lib/audit/types";
import { formatQuotaCountdown } from "@/lib/audit/quota-format";
import { fixSnippetsFor, type FixSnippet } from "@/lib/audit/snippets";
import { getAuthHeaders } from "@/lib/auth/client-token";
import {
  getSavedReportsSnapshot,
  getServerSavedReportsSnapshot,
  listSavedReportsFrom,
  subscribeSavedReports,
} from "@/lib/report/store";
import { LogoMark } from "@/components/logo";
import { AccountMenu } from "@/components/account-menu";
import { ReportActions } from "@/components/report-actions";
import { ScanConsole } from "@/components/scan-console";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { useSession } from "@/components/use-session";
import { isTurnstileEnabled } from "@/lib/bot/turnstile-client";

// Thrown when the server asks for a fresh browser check. Handled separately so
// it never lands in the generic error state or blocks the automatic retry.
class CaptchaRetrySignal extends Error {}

// Stable snapshots so useSyncExternalStore doesn't resubscribe on every render.
const subscribeNothing = () => () => {};
const getHydrated = () => true;
const getServerHydrated = () => false;

// Animation styles, injected once. Kept in a hook so they are attached from a
// real component (a module-level useEffect is never a valid hook call).
function useScanAnimations() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const style = document.createElement("style");
    style.textContent = `
    .bg-animate-gradient {
      background-size: 400% 400%;
      animation: gradient-animation 15s ease infinite;
    }
    @keyframes gradient-animation {
      0% { background-position: 0% 85%; }
      50% { background-position: 100% 15%; }
      100% { background-position: 0% 85%; }
    }
    @keyframes confetti-burst {
      0%   { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 1; }
      100% { transform: translate3d(var(--drift, 0px), 320px, 0) rotate(540deg); opacity: 0; }
    }
    .confetti-piece {
      position: absolute;
      top: -12px;
      width: 7px;
      height: 7px;
      border-radius: 1px;
      opacity: 0;
      animation: confetti-burst 1500ms cubic-bezier(0.2, 0.6, 0.4, 1) forwards;
    }
    .check-row {
      transition: background-color 160ms ease, border-color 160ms ease;
    }
    .check-row:hover {
      background-color: rgba(255, 255, 255, 0.03);
    }
    .no-anim * {
      animation: none !important;
      transition: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .bg-animate-gradient,
      .confetti-piece {
        animation: none !important;
      }
      .confetti-piece {
        display: none;
      }
    }
  `;
    document.head.appendChild(style);
    return () => {
      style.remove();
    };
  }, []);
}

function StatusIcon({ status }: { status: CheckStatus }) {
  if (status === "pass") return <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />;
  if (status === "fail") return <XCircle size={16} className="shrink-0 text-rose-400" />;
  if (status === "warn") return <Minus size={16} className="shrink-0 text-amber-400" />;
  return <Minus size={16} className="shrink-0 text-[#8B93A7]" />;
}

function ScoreRing({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(10, score)) / 10;
  const circumference = 2 * Math.PI * 42;
  const offset = circumference * (1 - pct);
  const color = score >= 8 ? "#34D399" : score >= 5 ? "#F0B429" : "#FB7185";

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90">
        <circle cx="50" cy="50" r="42" fill="none" stroke="#232935" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-2xl font-semibold text-white">{score.toFixed(1)}</span>
        <span className="text-[10px] uppercase tracking-wide text-[#8B93A7]">/ 10</span>
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ["#34D399", "#F0B429", "#60A5FA", "#FB7185", "#A78BFA", "#F9FAFB"];

/**
 * A small burst of confetti for high scores. Purely decorative (`aria-hidden`)
 * and fully disabled under `prefers-reduced-motion`.
 */
function ScoreConfetti({ active }: { active: boolean }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 26 }, (_, index) => ({
        left: `${(index * 3.7 + ((index * 13) % 7)) % 100}%`,
        delay: `${(index % 10) * 60}ms`,
        drift: `${((index % 5) - 2) * 30}px`,
        spin: `${(index % 2 === 0 ? 1 : -1) * (index * 23)}deg`,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
      })),
    []
  );

  if (!active) return null;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((piece, index) => (
        <span
          key={`${piece.left}-${index}`}
          className="confetti-piece"
          style={
            {
              left: piece.left,
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              transform: `rotate(${piece.spin})`,
              "--drift": piece.drift,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function SnippetBlock({ snippet }: { snippet: FixSnippet }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(snippet.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <details className="group rounded-md border border-white/10 bg-black/30">
      <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-slate-300 transition-colors hover:text-white [&::-webkit-details-marker]:hidden">
        <span className="mr-1.5 text-amber-400">+</span>
        {snippet.label}
      </summary>
      <div className="border-t border-white/10">
        <pre className="max-h-56 overflow-auto p-3 text-[11px] leading-relaxed text-[#C6CAD6]">
          <code>{snippet.code}</code>
        </pre>
        <div className="border-t border-white/10 px-3 py-1.5">
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-white"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copied" : "Copy Fix"}
          </button>
        </div>
      </div>
    </details>
  );
}

function CategoryCard({
  cat,
  url,
}: {
  cat: AuditResult["categories"][number];
  url: string;
}) {
  const [open, setOpen] = useState(false);
  const skipped = cat.score < 0;
  const warnings = cat.items.filter((item) => item.status === "warn").length;
  const confidence =
    typeof cat.confidence === "number" && cat.confidence < 1 ? cat.confidence : null;

  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 p-5 text-left"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-white">{cat.title}</h3>
            {!skipped && (
              <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-[#8B93A7]">
                {cat.passed}/{cat.total} passed
                {warnings > 0 ? ` · ${warnings} warning${warnings === 1 ? "" : "s"}` : ""}
              </span>
            )}
            {skipped && (
              <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-[#8B93A7]">
                Not applicable
              </span>
            )}
            {confidence !== null && (
              <span
                className="rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-2 py-0.5 text-[11px] text-amber-200"
                title="Average confidence across this category's checks"
              >
                {Math.round(confidence * 100)}% confidence
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#8B93A7]">{cat.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="text-lg font-semibold"
            style={{
              color: skipped
                ? "#8B93A7"
                : cat.score >= 8
                  ? "#34D399"
                  : cat.score >= 5
                    ? "#F0B429"
                    : "#FB7185",
            }}
          >
            {skipped ? "—" : cat.score.toFixed(1)}
          </span>
          <ChevronDown
            size={16}
            className={`text-[#8B93A7] transition-transform ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {!skipped && (
        <div className="h-1 w-full bg-white/5">
          <div
            className="h-1 rounded-r"
            style={{
              width: `${Math.max(0, Math.min(100, cat.score * 10))}%`,
              backgroundColor: cat.score >= 8 ? "#34D399" : cat.score >= 5 ? "#F0B429" : "#FB7185",
            }}
          />
        </div>
      )}

      {open && (
        <ul className="divide-y divide-white/[0.06] border-t border-white/[0.06] px-5">
          {cat.items.map((item) => {
            const snippets =
              item.status === "fail" || item.status === "warn"
                ? fixSnippetsFor(cat.id, item.label, url)
                : [];
            return (
              <li key={item.label} className="check-row -mx-2 flex items-start gap-2.5 rounded-md px-2 py-3">
                <StatusIcon status={item.status} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#C6CAD6]">{item.label}</p>
                  <p className="mt-0.5 text-xs text-[#8B93A7]">{item.detail}</p>
                  {typeof item.confidence === "number" && item.confidence < 1 && (
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-300/80">
                      {Math.round(item.confidence * 100)}% confidence
                      {item.confidenceNote ? ` — ${item.confidenceNote}` : ""}
                    </p>
                  )}
                  {snippets.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {snippets.map((snippet) => (
                        <SnippetBlock key={snippet.label} snippet={snippet} />
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ReportInsights({ result }: { result: AuditResult }) {
  const honesty = result.honesty;
  const delta = result.snapshotDelta;
  const contradictions = result.contradictions ?? [];
  const confidence = result.confidence;

  const hasHonesty = Boolean(honesty?.selfDomain && honesty.tradeoffs.length > 0);
  const hasDelta = Boolean(delta);
  const hasContradictions = contradictions.length > 0;
  const hasConfidence = Boolean(confidence);

  if (!hasHonesty && !hasDelta && !hasContradictions && !hasConfidence) return null;

  const lowConfidence =
    confidence?.entries
      .filter((entry) => entry.level !== "verified")
      .sort((a, b) => a.confidence - b.confidence)
      .slice(0, 8) ?? [];
  const confidenceTone =
    confidence?.level === "verified"
      ? "text-emerald-300"
      : confidence?.level === "partial"
        ? "text-amber-300"
        : "text-rose-300";

  return (
    <div className="mt-8 space-y-4">
      {hasHonesty && honesty && (
        <section
          aria-label="Honesty ceiling and trade-offs"
          data-non-dismissible="true"
          className="rounded-xl border border-amber-400/25 bg-amber-400/[0.04] p-5 sm:p-6"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <AlertTriangle size={16} className="shrink-0 text-amber-400" />
            Realism guard: self-audit limits (non-dismissible)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            {honesty.ceilingApplied
              ? `The raw scan scored ${honesty.scannedScore.toFixed(1)}/10, but a Vexora self-audit is capped at ${honesty.ceiling.toFixed(1)}/10.`
              : `Vexora self-audits are capped at ${honesty.ceiling.toFixed(1)}/10 and never presented as a perfect score.`}{" "}
            These trade-offs are part of the report and cannot be dismissed:
          </p>
          <ul className="mt-4 space-y-3">
            {honesty.tradeoffs.map((tradeoff) => (
              <li
                key={tradeoff.id}
                className="rounded-lg border border-white/10 bg-black/20 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-white">{tradeoff.title}</span>
                  <span className="rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                    {tradeoff.scope}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{tradeoff.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasDelta && delta && (
        <section
          aria-label="Snapshot delta"
          className="rounded-xl border border-white/10 bg-white/[0.02] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Fingerprint size={16} className="shrink-0 text-amber-400" />
              Snapshot delta
            </h2>
            <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-300">
              {delta.baseline
                ? "Baseline snapshot"
                : delta.changed
                  ? `Drift detected · ${delta.scoreDelta > 0 ? "+" : ""}${delta.scoreDelta.toFixed(1)}`
                  : "No drift"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{delta.summary}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8B93A7]">
            <span className="font-mono" title={delta.currentHash}>
              snapshot {delta.currentHash.slice(0, 12)}
            </span>
            {delta.previousHash && (
              <span className="font-mono" title={delta.previousHash}>
                previous {delta.previousHash.slice(0, 12)}
              </span>
            )}
            {!delta.baseline && (
              <>
                <span>{delta.addedIssues.length} new issue(s)</span>
                <span>{delta.resolvedIssues.length} resolved</span>
              </>
            )}
          </p>
          {delta.categoryChanges.length > 0 && (
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {delta.categoryChanges.slice(0, 8).map((change) => (
                <li
                  key={change.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-black/20 px-3 py-2 text-xs"
                >
                  <span className="truncate text-slate-300">{change.title}</span>
                  <span
                    className={`shrink-0 font-semibold tabular-nums ${
                      change.delta > 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {change.previous.toFixed(1)} → {change.current.toFixed(1)} (
                    {change.delta > 0 ? "+" : ""}
                    {change.delta.toFixed(1)})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {hasContradictions && (
        <section
          aria-label="Header contradictions"
          className="rounded-xl border border-rose-400/20 bg-rose-400/[0.03] p-5 sm:p-6"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <AlertTriangle size={16} className="shrink-0 text-rose-300" />
            Contradiction detector
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#8B93A7]">
            Headers and redirects that contradict each other. These findings are reported
            separately and do not change the category scores.
          </p>
          <ul className="mt-4 space-y-3">
            {contradictions.map((finding) => (
              <li
                key={finding.id}
                className="rounded-lg border border-white/10 bg-black/20 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      finding.severity === "fail"
                        ? "bg-rose-400/15 text-rose-200"
                        : "bg-amber-400/15 text-amber-200"
                    }`}
                  >
                    {finding.severity === "fail" ? "Contradiction" : "Weak pairing"}
                  </span>
                  <span className="text-xs uppercase tracking-wide text-[#8B93A7]">
                    {finding.kind.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-medium text-white">{finding.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{finding.detail}</p>
                {finding.evidence.length > 0 && (
                  <ul className="mt-2 space-y-1 font-mono text-[10px] leading-relaxed text-slate-400">
                    {finding.evidence.slice(0, 4).map((line) => (
                      <li key={line} className="break-all rounded bg-black/30 px-2 py-1">
                        {line}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasConfidence && confidence && (
        <section
          aria-label="Blind-spot and confidence ledger"
          className="rounded-xl border border-white/10 bg-white/[0.02] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Info size={16} className="shrink-0 text-sky-300" />
              Blind-spot &amp; confidence ledger
            </h2>
            <span className={`text-xs font-semibold ${confidenceTone}`}>
              {Math.round(confidence.overall * 100)}% overall confidence · {confidence.level}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#8B93A7]">
            {confidence.verified}/{confidence.total} checks verified · {confidence.partial} partial ·{" "}
            {confidence.unverified} unverified. Low-confidence passes count for less than a full
            point, so uncertain signals cannot inflate scores.
          </p>

          {confidence.blindSpots.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {confidence.blindSpots.map((spot) => (
                <li
                  key={spot.id}
                  className="rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-4 py-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                      {spot.kind.replace(/_/g, " ")}
                    </span>
                    <span className="text-sm font-medium text-white">{spot.surface}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{spot.reason}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{spot.impact}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-400">
              No blocked, timed-out or truncated probes were observed on this run.
            </p>
          )}

          {lowConfidence.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8B93A7]">
                Checks with reduced confidence
              </p>
              <ul className="mt-2 space-y-1.5">
                {lowConfidence.map((entry) => (
                  <li
                    key={`${entry.categoryId}:${entry.check}`}
                    className="rounded-md border border-white/[0.06] bg-black/20 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-200">{entry.check}</span>
                      <span className="shrink-0 text-amber-300">
                        {Math.round(entry.confidence * 100)}% · {entry.level}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-1 leading-relaxed text-slate-400">{entry.note}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function FixCard({ fix }: { fix: AuditResult["fixes"][number] }) {
  const [copied, setCopied] = useState(false);

  function copyDiff() {
    if (!fix.diff) return;
    navigator.clipboard.writeText(fix.diff).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.02] p-5">
      <span className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-xs font-medium text-amber-400">
        {fix.categoryLabel}
      </span>
      <h3 className="mt-3 text-base font-medium text-white">{fix.title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#8B93A7]">{fix.evidence}</p>
      <p className="mt-2 text-sm leading-relaxed text-[#C6CAD6]">{fix.recommendation}</p>

      {fix.diff && (
        <div className="mt-4 overflow-hidden rounded-md border border-white/10 bg-black/40">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
            <span className="text-[11px] uppercase tracking-wide text-[#8B93A7]">Diff</span>
            <button
              type="button"
              onClick={copyDiff}
              className="inline-flex items-center gap-1 text-xs text-[#8B93A7] hover:text-white"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
          <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-[#C6CAD6]">
            <code>{fix.diff}</code>
          </pre>
        </div>
      )}
    </div>
  );
}

function AuditContent() {
  useScanAnimations();
  const router = useRouter();
  const params = useSearchParams();
  const url = params.get("url") || "";
  const savedId = params.get("saved") || "";

  const { status, session } = useSession();

  // Saved reports live in localStorage, which only exists in the browser.
  // useSyncExternalStore keeps the server snapshot empty and re-renders after
  // hydration rather than setting state from an effect.
  const rawReports = useSyncExternalStore(
    subscribeSavedReports,
    getSavedReportsSnapshot,
    getServerSavedReportsSnapshot
  );
  const hydrated = useSyncExternalStore(subscribeNothing, getHydrated, getServerHydrated);
  const savedReport = useMemo(
    () =>
      savedId
        ? listSavedReportsFrom(rawReports).find((report) => report.id === savedId) ?? null
        : null,
    [rawReports, savedId]
  );

  const [fetched, setFetched] = useState<AuditResult | null>(null);
  const [fetchError, setFetchError] = useState("");
  const [doneKey, setDoneKey] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<number | null>(null);
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Turnstile verification (only active when a site key is configured). The
  // token is single-use, so each attempt waits for a fresh one.
  const captchaEnabled = isTurnstileEnabled();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [captchaError, setCaptchaError] = useState("");
  const captchaRetriesRef = useRef(0);

  const usingSaved = Boolean(savedId);
  const sessionEmail = session?.email ?? null;
  const sessionVerified = session?.emailVerified;
  // Saved reports are read-only and stay visible; only running a new scan needs
  // a verified email.
  const needsVerification = sessionVerified === false && !usingSaved;
  const fetchKey = !usingSaved && url ? url : "";
  // A fresh scan waits for Turnstile (when configured) before the request goes
  // out. The security card is shown inline above the scan, not as an overlay.
  const canRunScan =
    status === "ready" && Boolean(sessionEmail) && !needsVerification && !usingSaved;
  const scanComplete = Boolean(fetchKey) && doneKey === fetchKey;
  const showSecurityCard = captchaEnabled && canRunScan && Boolean(fetchKey) && !scanComplete;
  const awaitingCaptcha = showSecurityCard && !captchaToken;
  const captchaVerified = Boolean(captchaToken);
  const fetching = Boolean(fetchKey) && doneKey !== fetchKey && !awaitingCaptcha;

  const result = usingSaved
    ? savedReport?.result ?? null
    : doneKey === fetchKey && fetched
      ? fetched
      : null;
  const error = usingSaved
    ? hydrated && !savedReport
      ? "That saved report isn't stored in this browser. Run a new audit to create one."
      : ""
    : doneKey === fetchKey
      ? fetchError
      : "";
  const loading = needsVerification ? false : usingSaved ? !hydrated : fetching;

  // Top three moves with the biggest score upside. A ready-to-paste fix counts
  // as a quick win; anything needing manual investigation is a deep fix.
  const roadmap = useMemo(() => {
    if (!result) return [];
    return result.fixes
      .map((fix) => {
        const category = result.categories.find((item) => item.id === fix.categoryId);
        const gap = category && category.score >= 0 ? 10 - category.score : 0;
        const quickWin = Boolean(fix.diff);
        return { fix, quickWin, impact: gap + (quickWin ? 2 : 0) };
      })
      .sort((a, b) => b.impact - a.impact)
      .slice(0, 3);
  }, [result]);

  useEffect(() => {
    if (status !== "ready") return;

    // Saved reports are local-only and read-only, so they can be opened without
    // an account; running a fresh scan still requires sign-in and verification.
    if (!sessionEmail && !savedId) {
      const next = `/audit`;
      router.replace(`/sign-in?next=${encodeURIComponent(next)}&url=${encodeURIComponent(url)}`);
      return;
    }

    if (sessionVerified === false) return;
    if (savedId) return;
    if (!url) {
      router.replace("/");
      return;
    }
    // Already scanned (or failed) this URL: a later state change must not buy
    // a second scan from the same account.
    if (doneKey === url) return;
    // Wait for Turnstile when it is configured.
    if (awaitingCaptcha) return;

    let cancelled = false;
    const controller = new AbortController();

    void (async () => {
      const authHeaders = await getAuthHeaders();
      if (cancelled) return;

      fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(captchaToken ? { url, captchaToken } : { url }),
        signal: controller.signal,
      })
        .then(async (res) => {
          const data = await res.json();
          const remainingHeader = res.headers.get("X-Audit-Quota-Remaining");
          if (remainingHeader !== null && !Number.isNaN(Number(remainingHeader))) {
            setRemaining(Number(remainingHeader));
          }
          const limitHeader = res.headers.get("X-Audit-Quota-Limit");
          if (limitHeader !== null && !Number.isNaN(Number(limitHeader))) {
            setQuotaLimit(Number(limitHeader));
          }
          if (!res.ok) {
            const headerRetryAfter = Number(res.headers.get("Retry-After") ?? 0);
            const retryAfter =
              headerRetryAfter > 0
                ? headerRetryAfter
                : typeof data.retryAfter === "number"
                  ? data.retryAfter
                  : 0;
            // 402 is the plan's daily allowance; 429 is the short-window limiter.
            if ((res.status === 429 || res.status === 402) && retryAfter > 0) {
              const resetAt = Date.now();
              setNow(resetAt);
              setRetryAt(resetAt + retryAfter * 1000);
            }

            if (data.code === "captcha_required" || data.code === "captcha_failed") {
              setCaptchaToken(null);
              setCaptchaError(data.error || "Browser verification expired. Retrying…");
              // Auto-retry a fresh challenge a couple of times, then let the
              // person trigger it with the retry button.
              if (captchaRetriesRef.current < 2) {
                captchaRetriesRef.current += 1;
                setCaptchaResetKey((key) => key + 1);
              }
              throw new CaptchaRetrySignal();
            }
            if (data.code === "captcha_unavailable") {
              setCaptchaToken(null);
              setCaptchaError(data.error || "Browser verification is temporarily unavailable.");
              throw new CaptchaRetrySignal();
            }

            // The server rejected the session, not the URL. Send the person to
            // the right recovery step instead of showing a dead-end error.
            const query = new URLSearchParams({ next: "/audit" });
            if (url) query.set("url", url);
            if (res.status === 401) {
              router.replace(`/sign-in?${query.toString()}`);
            } else if (res.status === 403) {
              router.replace(`/verify-email?${query.toString()}`);
            }

            throw new Error(data.error || "Audit failed.");
          }
          return data as AuditResult;
        })
        .then((data) => {
          if (cancelled) return;
          captchaRetriesRef.current = 0;
          setCaptchaError("");
          setFetched(data);
          setFetchError("");
          setDoneKey(url);
        })
        .catch((err) => {
          if (err instanceof CaptchaRetrySignal) return;
          const aborted = err instanceof DOMException && err.name === "AbortError";
          if (cancelled || aborted) return;
          setFetchError(err instanceof Error ? err.message : "Something went wrong.");
          setDoneKey(url);
        });
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // Depend on stable identity fields, not the session object: AuthSync writes
    // a fresh object after sign-in/token refresh, and rerunning this effect
    // would launch (and charge) a second audit for the same URL.
  }, [
    url,
    savedId,
    router,
    status,
    sessionEmail,
    sessionVerified,
    doneKey,
    awaitingCaptcha,
    captchaToken,
  ]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  const retryIn = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;

  function retryCaptcha() {
    setCaptchaToken(null);
    setCaptchaError("");
    captchaRetriesRef.current = 0;
    setCaptchaResetKey((key) => key + 1);
  }

  function handleCaptchaExpire() {
    setCaptchaToken(null);
    setCaptchaError("Security check expired. Complete it again to continue.");
    setCaptchaResetKey((key) => key + 1);
  }

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#0A0E14] text-[#E7E9EE]">
      <div
        aria-hidden
        className="bg-animate-gradient pointer-events-none absolute inset-0 -z-10 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(55% 45% at 15% 0%, rgba(240,180,41,0.12), transparent 70%), radial-gradient(45% 40% at 95% 15%, rgba(52,211,153,0.10), transparent 70%), radial-gradient(50% 40% at 50% 100%, rgba(96,165,250,0.08), transparent 70%)",
        }}
      />
      <header className="border-b border-white/10 bg-[#07090e]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <span className="text-base font-semibold tracking-tight text-white">Vexora</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/reports"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
            >
              <Bookmark size={13} />
              <span className="hidden sm:inline">Saved reports</span>
            </Link>
            {status === "ready" && session && <AccountMenu session={session} />}
          </div>
        </div>
      </header>

      <main className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-[#8B93A7] transition-colors hover:text-white"
          >
            <ArrowLeft size={15} />
            Back to home
          </Link>

          {needsVerification && (
            <div className="mx-auto mt-16 max-w-xl rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-6 text-center">
              <p className="text-sm font-semibold text-amber-200">Verify your email to run audits</p>
              <p className="mt-2 text-sm leading-relaxed text-amber-200/75">
                Audits are limited to verified accounts. Confirm the link we sent to{" "}
                <span className="font-medium text-amber-100">{session?.email}</span>, then come
                back here.
              </p>
              <Link
                href={`/verify-email?next=${encodeURIComponent("/audit")}&url=${encodeURIComponent(url)}`}
                className="ux-press group mt-5 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                Verify email
                <ArrowRight size={15} className="ux-arrow" />
              </Link>
            </div>
          )}

          {showSecurityCard && (
            <section aria-label="Security check" className="mx-auto mt-16 w-full max-w-md">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl">
                {captchaVerified ? (
                  <div role="status" className="flex flex-col items-center gap-2 text-center">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-400/25 bg-emerald-400/10">
                      <CheckCircle2 size={18} className="text-emerald-400" />
                    </span>
                    <p className="text-sm font-semibold text-white">Verified</p>
                    <p className="text-xs text-slate-400">Security check passed.</p>
                  </div>
                ) : (
                  <>
                    <div className="text-center">
                      <h2 className="inline-flex items-center justify-center gap-2 text-sm font-semibold tracking-tight text-white">
                        <ShieldCheck size={15} className="text-amber-400" />
                        Security check
                      </h2>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        Complete the quick check below to start your audit.
                      </p>
                    </div>
                    <div className="mt-5 flex justify-center rounded-xl border border-white/10 bg-black/30 px-4 py-3">
                      <TurnstileWidget
                        action="audit"
                        onToken={(token) => {
                          setCaptchaError("");
                          setCaptchaToken(token);
                        }}
                        onError={(message) => {
                          setCaptchaToken(null);
                          setCaptchaError(message);
                        }}
                        onExpire={handleCaptchaExpire}
                        resetKey={captchaResetKey}
                        className="flex min-h-[65px] items-center justify-center"
                      />
                    </div>
                    {captchaError && (
                      <div
                        role="alert"
                        className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-center"
                      >
                        <p className="text-xs leading-relaxed text-rose-200">{captchaError}</p>
                        <button
                          type="button"
                          onClick={retryCaptcha}
                          className="ux-press mt-2 inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                        >
                          <RotateCw size={12} />
                          Retry check
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          )}

          {!needsVerification && !awaitingCaptcha && loading && (
            savedId ? (
              <div className="mx-auto mt-16 max-w-xl rounded-2xl border border-white/10 bg-zinc-900/70 p-6 text-center shadow-2xl shadow-black/40 backdrop-blur-xl">
                <p className="text-sm text-[#8B93A7]">Opening your saved report…</p>
              </div>
            ) : (
              <ScanConsole
                targets={[url]}
                variant="audit"
                className={`mx-auto max-w-xl ${showSecurityCard ? "mt-6" : "mt-16"}`}
              />
            )
          )}

          {!needsVerification && !awaitingCaptcha && !loading && error && (
            <div
              aria-live="polite"
              className="mx-auto mt-16 max-w-xl rounded-xl border border-rose-400/20 bg-rose-400/5 p-6 text-center"
            >
              <p className="text-sm text-rose-300">{error}</p>
              {retryIn > 0 ? (
                <div className="mt-4">
                  <p className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-4 py-2 font-mono text-sm tabular-nums text-slate-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                    Next scan unlocks in {formatQuotaCountdown(retryIn)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Your daily audit allowance refreshes at 00:00 UTC.
                  </p>
                  <Link
                    href="/pricing"
                    className="ux-press group mt-4 inline-flex items-center gap-1.5 rounded-md border border-amber-400/25 bg-amber-400/[0.06] px-4 py-2 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/[0.12]"
                  >
                    See plans for more audits
                    <ArrowRight size={15} className="ux-arrow" />
                  </Link>
                </div>
              ) : (
                <Link
                  href="/#audit"
                  className="ux-press group mt-4 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
                >
                  Try another URL
                  <ArrowRight size={15} className="ux-arrow" />
                </Link>
              )}
            </div>
          )}

          {!needsVerification && !awaitingCaptcha && !loading && result && (
            <>
              <div className="relative mt-8 overflow-hidden rounded-xl border border-white/10 bg-white/[0.02] p-6">
                <ScoreConfetti active={result.overallScore >= 8} />
                <div className="relative flex flex-col items-start gap-6 sm:flex-row sm:items-center">
                  <ScoreRing score={result.overallScore} />
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-[#8B93A7]">
                      {savedId ? "Saved audit for" : "Audit result for"}
                    </p>
                    <h1 className="mt-1 truncate text-xl font-semibold text-white">
                      {result.hostname}
                    </h1>
                    <p className="mt-2 text-sm text-[#8B93A7]">
                      Fetched in {result.responseTimeMs}ms · {result.categories.length} categories ·{" "}
                      {result.categories.reduce((sum, category) => sum + category.items.length, 0)}{" "}
                      checks run live
                      {remaining !== null
                        ? ` · ${remaining} of ${quotaLimit ?? "?"} daily scans left today (resets 00:00 UTC)`
                        : ""}.
                    </p>
                    {result.honesty?.ceilingApplied && (
                      <p className="mt-1 text-xs text-amber-300">
                        Honesty guard: raw score {result.honesty.scannedScore.toFixed(1)} capped at{" "}
                        {result.honesty.ceiling.toFixed(1)}/10 for a Vexora self-audit.
                      </p>
                    )}
                    <ReportActions result={result} />
                  </div>
                </div>
              </div>

              <ReportInsights result={result} />

              {roadmap.length > 0 && (
                <section className="mt-8 rounded-xl border border-amber-400/15 bg-amber-400/[0.03] p-5 sm:p-6">
                  <h2 className="text-lg font-semibold text-white">Priority roadmap</h2>
                  <p className="mt-1 text-sm text-[#8B93A7]">
                    The top three moves that raise this score fastest, ordered by impact.
                  </p>
                  <ol className="mt-4 space-y-3">
                    {roadmap.map(({ fix, quickWin }, index) => (
                      <li key={fix.title} className="flex gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-xs font-bold text-amber-300">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                            {fix.title}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                quickWin
                                  ? "bg-emerald-400/10 text-emerald-300"
                                  : "bg-sky-400/10 text-sky-300"
                              }`}
                            >
                              {quickWin ? "Quick win" : "Deep fix"}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                            {fix.recommendation}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {result.fixes.length > 0 && (
                <section className="mt-12">
                  <h2 className="text-xl font-semibold text-white">Every recommended fix</h2>
                  <p className="mt-1 text-sm text-[#8B93A7]">
                    Your lowest-scoring, highest-impact items — with evidence and the exact change
                    to ship.
                  </p>
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    {result.fixes.map((fix) => (
                      <FixCard key={fix.title} fix={fix} />
                    ))}
                  </div>
                </section>
              )}

              <section className="mt-12">
                <h2 className="text-xl font-semibold text-white">Full audit</h2>
                <p className="mt-1 text-sm text-[#8B93A7]">
                  Every finding below comes from a real fetch against {result.finalUrl}, not a guess.
                </p>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  {result.categories.map((cat) => (
                    <CategoryCard key={cat.id} cat={cat} url={result.finalUrl} />
                  ))}
                </div>
              </section>

              <div className="mt-12 flex justify-center">
                <Link
                  href="/#audit"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.06]"
                >
                  Run another audit
                  <ArrowRight size={15} />
                </Link>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function AuditPage() {
  return (
    <Suspense fallback={null}>
      <AuditContent />
    </Suspense>
  );
}
