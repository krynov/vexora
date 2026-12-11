"use client";

import { useState } from "react";
import { CalendarClock, Code2, Lock, ScanSearch, Users } from "lucide-react";

const TOOLS = [
  {
    icon: Users,
    title: "Competitor comparison",
    body: "Put your site next to three competitors and diff security, speed and SEO side by side.",
  },
  {
    icon: ScanSearch,
    title: "Full-site crawl",
    body: "Crawl up to 500 pages, group issues by template and export one prioritised queue.",
  },
  {
    icon: CalendarClock,
    title: "Scheduled audits",
    body: "Run weekly checks, watch regressions and get a delta report after every deploy.",
  },
  {
    icon: Code2,
    title: "Advanced scan options",
    body: "Choose crawl depth, render JavaScript, add request headers and tune the check set.",
  },
];

/**
 * Deliberately inert Pro controls. They look like real actions, but a locked
 * item never navigates, fires a scan or starts checkout — it only explains why
 * the feature is unavailable. This keeps the roadmap visible without pretending
 * the features exist.
 */
export function LockedProTools({ compact = false }: { compact?: boolean }) {
  const [notice, setNotice] = useState("");

  function handleLocked(title: string) {
    setNotice(`${title} is locked until Pro launches. Nothing was started or charged.`);
  }

  return (
    <div className="w-full">
      <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
        {TOOLS.map(({ icon: Icon, title, body }) => (
          <button
            key={title}
            type="button"
            aria-disabled="true"
            title={`${title} — locked until Pro launches`}
            onClick={() => handleLocked(title)}
            className="group relative cursor-not-allowed rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left opacity-80 transition-colors hover:border-white/15 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          >
            <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              <Lock size={10} />
              Pro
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
        {notice || "Locked controls are disabled — hovering or clicking never starts an action."}
      </p>
    </div>
  );
}
