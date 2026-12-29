"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Check,
  Copy,
  Link2,
  Share2,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/auth/client-token";
import type { AuditResult } from "@/lib/audit/types";
import { badgeTierLabel } from "@/lib/report/badge";
import {
  encodeShare,
  htmlBadge,
  markdownBadge,
  shareUrl,
  toSharePayload,
} from "@/lib/report/share";
import { isTrackingIdFormat, shortTrackingId } from "@/lib/report/tracking-shared";

type CopyTarget = "link" | "markdown" | "html";

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Permission denied or insecure context: try the selection fallback.
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

interface ShareReportModalProps {
  result: AuditResult;
  onClose: () => void;
}

/**
 * Share dialog for a finished audit. Rendered in a portal so the card's
 * `overflow-hidden` and stacking context can't clip it on mobile or desktop.
 */
export function ShareReportModal({ result, onClose }: ShareReportModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const clearCopiedRef = useRef<number | null>(null);
  const [copied, setCopied] = useState<CopyTarget | "">("");
  const [status, setStatus] = useState("");
  const [badge, setBadge] = useState<{
    token: string;
    tier: string;
    status: string;
    iat: number;
    exp: number;
  } | null>(null);
  const [badgeState, setBadgeState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [tracking, setTracking] = useState<
    | { status: "loading"; id: null }
    | { status: "saved"; id: string }
    | { status: "unavailable"; id: null }
  >({ status: "loading", id: null });

  // Share link: scorecard + snapshot delta only, persisted behind a verifiable
  // `vx_...` tracking ID. Badge/Embed: a separately signed score/tier/status
  // payload with its own timestamp window.
  const share = useMemo(() => {
    const origin = window.location.origin;
    const link = shareUrl(origin, result, tracking.id);
    return {
      link,
      markdown: badge ? markdownBadge(origin, result, link, badge.token) : "",
      html: badge ? htmlBadge(origin, result, link, badge.token) : "",
    };
  }, [result, badge, tracking.id]);

  // Badge/Embed payloads use a server-signed token (score + tier + status +
  // timestamps). Minting it needs a signed-in account, so the share link stays
  // available even when this call fails.
  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const headers = await getAuthHeaders();
        if (!active) return;
        if (!headers.Authorization) {
          setBadgeState("unavailable");
          return;
        }
        const response = await fetch(
          `/api/badge/token?score=${encodeURIComponent(result.overallScore.toFixed(1))}`,
          { headers, cache: "no-store" }
        );
        if (!response.ok) throw new Error("Badge token request failed");
        const data = (await response.json()) as {
          token?: unknown;
          tier?: unknown;
          status?: unknown;
          iat?: unknown;
          exp?: unknown;
        };
        if (!active) return;
        if (
          typeof data.token === "string" &&
          data.token &&
          typeof data.tier === "string" &&
          typeof data.status === "string" &&
          typeof data.iat === "number" &&
          typeof data.exp === "number"
        ) {
          setBadge({
            token: data.token,
            tier: data.tier,
            status: data.status,
            iat: data.iat,
            exp: data.exp,
          });
          setBadgeState("ready");
        } else {
          setBadgeState("unavailable");
        }
      } catch {
        if (active) setBadgeState("unavailable");
      }
    })();

    return () => {
      active = false;
    };
  }, [result.overallScore]);

  // Persist the scorecard/delta under a verifiable tracking ID. Best-effort:
  // if storage is unavailable the share link still carries the scorecard in
  // its URL fragment, just without a `tid` lookup.
  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const sharePayload = encodeShare(toSharePayload(result));
        const headers = await getAuthHeaders();
        if (!active) return;
        const response = await fetch("/api/report/track", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ share: sharePayload }),
          cache: "no-store",
        });
        if (!active) return;
        if (!response.ok) {
          setTracking({ status: "unavailable", id: null });
          return;
        }
        const data = (await response.json()) as { id?: unknown };
        if (!active) return;
        if (isTrackingIdFormat(data.id)) setTracking({ status: "saved", id: data.id });
        else setTracking({ status: "unavailable", id: null });
      } catch {
        if (active) setTracking({ status: "unavailable", id: null });
      }
    })();

    return () => {
      active = false;
    };
  }, [result]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (clearCopiedRef.current !== null) {
        window.clearTimeout(clearCopiedRef.current);
      }
      previousFocus?.focus?.();
    };
  }, [onClose]);

  async function handleCopy(target: CopyTarget, label: string, value: string) {
    const ok = await copyToClipboard(value);
    if (clearCopiedRef.current !== null) {
      window.clearTimeout(clearCopiedRef.current);
    }
    if (ok) {
      setCopied(target);
      setStatus(`${label} copied to clipboard.`);
      clearCopiedRef.current = window.setTimeout(() => {
        setCopied("");
      }, 2000);
    } else {
      setCopied("");
      setStatus(`Couldn't copy automatically. Select the ${label.toLowerCase()} and copy it.`);
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close share dialog"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-report-title"
        className="ux-pop relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-white/10 bg-[#0d1119] p-5 text-slate-200 shadow-2xl shadow-black/60 sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="share-report-title"
              className="flex items-center gap-2 text-base font-semibold text-white"
            >
              <Share2 size={16} className="shrink-0 text-amber-400" />
              Share this report
            </h2>
            <p className="mt-1 truncate text-xs text-slate-400">
              {result.hostname} · {result.overallScore.toFixed(1)}/10 overall
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="ux-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          >
            <X size={15} />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          Anyone with this link can view the scorecard and its snapshot delta. It carries only
          scores, category names, top fixes and drift counts in the URL fragment — never account
          details. Badge and embed snippets are signed separately with your tier and a timestamp.
        </p>

        <div className="mt-4">
          <label
            htmlFor="share-report-url"
            className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"
          >
            Share link
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Link2
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                id="share-report-url"
                type="text"
                readOnly
                value={share.link}
                onFocus={(event) => event.currentTarget.select()}
                className="w-full min-w-0 rounded-lg border border-white/10 bg-black/35 py-2.5 pl-8 pr-3 text-xs text-slate-200 outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleCopy("link", "Share link", share.link)}
              className={`ux-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 ${
                copied === "link"
                  ? "bg-emerald-400 text-[#07100c]"
                  : "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
              }`}
            >
              {copied === "link" ? <Check size={14} /> : <Copy size={14} />}
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
          </div>
          <p
            role="status"
            aria-live="polite"
            className={`mt-2 min-h-[1rem] text-xs ${
              status.startsWith("Couldn't") ? "text-rose-300" : "text-emerald-300"
            }`}
          >
            {status}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            {tracking.status === "loading" && "Minting a verifiable tracking ID for this scorecard…"}
            {tracking.status === "saved" && (
              <>
                Tracking ID{" "}
                <code
                  title={tracking.id}
                  className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[10px] text-slate-300"
                >
                  {shortTrackingId(tracking.id)}
                </code>{" "}
                — saved server-side and verifiable from the footer lookup.
              </>
            )}
            {tracking.status === "unavailable" &&
              "Tracking ID lookup is unavailable right now; the link still carries the scorecard and delta in its URL fragment."}
          </p>
        </div>

        <details className="group mt-3 rounded-lg border border-white/10 bg-black/20">
          <summary className="cursor-pointer list-none px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:text-white">
            Badge / Embed (signed separately)
          </summary>
          <div className="border-t border-white/10 p-3">
            {badgeState === "loading" && (
              <p role="status" className="text-xs text-slate-400">
                Preparing signed badge payload…
              </p>
            )}
            {badgeState === "unavailable" && (
              <p className="text-xs leading-relaxed text-slate-400">
                Badge and embed payloads need a signed-in session so the score, tier and status
                can be signed with a timestamp. The share link above works without one.
              </p>
            )}
            {badgeState === "ready" && badge && (
              <div className="space-y-3">
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Signed payload:{" "}
                  <span className="text-slate-300">
                    {badgeTierLabel(badge.tier)} tier · {badge.status} · expires{" "}
                    {new Date(badge.exp * 1000).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                </p>
                {(
                  [
                    ["markdown", "Markdown badge", share.markdown],
                    ["html", "HTML badge", share.html],
                  ] as const
                ).map(([target, label, value]) => (
                  <div key={target}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wide text-slate-500">
                        {label}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(target, label, value)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40"
                      >
                        {copied === target ? <Check size={12} /> : <Copy size={12} />}
                        {copied === target ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <pre className="mt-1 max-h-24 overflow-auto rounded border border-white/10 bg-black/40 p-2 text-[10px] leading-relaxed text-slate-300">
                      <code className="whitespace-pre-wrap break-all">{value}</code>
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <a
            href={share.link}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            Open shared page
            <ArrowUpRight size={13} />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="ux-press inline-flex items-center justify-center rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
