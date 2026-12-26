import Link from "next/link";
import { ArrowRight, Check, Layers, Swords, Terminal } from "lucide-react";
import { PLAN_LIMITS } from "@/lib/plans/config";

const TOOLS = [
  {
    icon: Swords,
    plan: "Standard & Pro",
    title: "Competitor head-to-head battles",
    body: "Put two live sites side by side with the same read-only engine and get one clear winner.",
  },
  {
    icon: Terminal,
    plan: "Standard & Pro",
    title: "Developer API + priority queue",
    body: "30 requests/minute on Standard and 60 on Pro, plus priority report generation for your team.",
  },
  {
    icon: Layers,
    plan: "Pro",
    title: "Bulk audits + CSV export",
    body: "Queue up to 20 client URLs at once and export findings for client reporting.",
  },
];

/**
 * Plan highlights for the home page. Purely informational: every link goes to
 * /pricing, and no card starts a scan, navigates to checkout or charges.
 */
export function PlanTools() {
  return (
    <div className="w-full">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map(({ icon: Icon, plan, title, body }) => (
          <div
            key={title}
            className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400/10 text-amber-300">
                <Icon size={17} />
              </span>
              <span className="rounded-full border border-amber-400/25 bg-amber-400/[0.08] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                {plan}
              </span>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-100">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{body}</p>
          </div>
        ))}
      </div>

      <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Check size={13} className="text-emerald-400" />
          Free {PLAN_LIMITS.free.auditsPerDay}/day
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Check size={13} className="text-emerald-400" />
          Standard {PLAN_LIMITS.growth.auditsPerDay}/day
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Check size={13} className="text-emerald-400" />
          Pro {PLAN_LIMITS.pro.auditsPerDay}/day
        </span>
        <Link
          href="/pricing"
          className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200"
        >
          Compare plans
          <ArrowRight size={13} />
        </Link>
      </p>
    </div>
  );
}
