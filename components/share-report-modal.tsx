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
import { htmlBadge, markdownBadge, shareUrl } from "@/lib/report/share";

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
  const [badgeToken, setBadgeToken] = useState<string | null>(null);
  const [badgeState, setBadgeState] = useState<"loading" | "ready" | "unavailable">("loading");

  const share = useMemo(() => {
    const origin = window.location.origin;
    const link = shareUrl(origin, result);
    return {
      link,
      markdown: badgeToken ? markdownBadge(origin, result, link, badgeToken) : "",
      html: badgeToken ? htmlBadge(origin, result, link, badgeToken) : "",
    };
  }, [result, badgeToken]);

  // Badge embeds use a server-signed score token. Minting it needs a signed-in
  // account, so the link itself stays available even when that call fails.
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
        const data = (await response.json()) as { token?: unknown };
        if (!active) return;
        if (typeof data.token === "string" && data.token) {
          setBadgeToken(data.token);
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
          Anyone with this link can view the scorecard. It carries only scores, category
          names and top fixes in the URL fragment — never account details.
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
        </div>

        <details className="group mt-2 rounded-lg border border-white/10 bg-black/20">
          <summary className="cursor-pointer list-none px-3 py-2.5 text-xs font-medium text-slate-300 transition-colors hover:text-white">
            Badge embeds for your README
          </summary>
          <div className="border-t border-white/10 p-3">
            {badgeState === "loading" && (
              <p role="status" className="text-xs text-slate-400">
                Preparing signed badge embeds…
              </p>
            )}
            {badgeState === "unavailable" && (
              <p className="text-xs leading-relaxed text-slate-400">
                Badge embeds need a signed-in session so the score can be signed. The share
                link above works without one.
              </p>
            )}
            {badgeState === "ready" && (
              <div className="space-y-3">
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
