"use client";

import { useState } from "react";
import { ShieldCheck, Check, Loader2, X } from "lucide-react";

const TOOLS = [
  {
    icon: ShieldCheck,
    title: "Full-site crawl",
    body: "Crawl up to 500 pages, group issues by template and export one prioritised queue.",
  },
  {
    icon: Check,
    title: "Scheduled audits",
    body: "Run weekly checks, watch regressions and get a delta report after every deploy.",
  },
  {
    icon: X,
    title: "Advanced scan options",
    body: "Choose crawl depth, render JavaScript, add request headers and tune the check set.",
  },
];

/**
 * Inert Pro controls. They show the feature availability for verified accounts.
 * Verified signed-in users get 3 competitor audits per 24h. Locked items never
 * navigate, fire a scan or start checkout — they only explain availability.
 */
export function LockedProTools({ compact = false }: { compact?: boolean }) {
  const [notice, setNotice] = useState("");

  function handleLocked(title: string) {
    setNotice(`${title} is currently unavailable.`);
  }

  return (
    <div className="w-full">
      <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
        {TOOLS.map(({ icon: Icon, title, body }) => (
          <button
            key={title}
            type="button"
            aria-disabled="true"
            title={`${title} — unavailable until Pro launches`}
            onClick={() => handleLocked(title)}
            className="group relative cursor-not-allowed rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left opacity-80 transition-colors hover:border-white/15 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          >
            <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              <ShieldCheck size={10} />
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.04] text-slate-400 group-hover:text-amber-300">
              <Icon size={17} />
            </span>
            <span className="mt-3 block text-sm font-semibold text-slate-200">{title}</span>
            <span className="mt-1 block text-xs leading-relaxed text-slate-500">{body}</span>
          </button>
        ))}
      </div>

      <p
        role="status"
        aria-live="polite"
        className={`mt-3 min-h-5 text-xs ${
          notice ? "text-amber-200/90" : "text-slate-500"
        }`}
      >
        {notice || "Some controls are currently unavailable."}
      </p>
    </div>
  );
}
