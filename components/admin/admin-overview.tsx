"use client";

import Link from "next/link";
import {
  CreditCard,
  ScrollText,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { OpsHealthStrip } from "@/components/admin/ops-health-strip";
import { PlanAuditLogsPanel } from "@/components/admin/plan-logs";

const QUICK_LINKS = [
  {
    href: "/admin/tickets",
    label: "Tickets",
    description: "Review contact tickets and update status or public notes.",
    icon: Ticket,
  },
  {
    href: "/admin/plans",
    label: "Plans",
    description: "Assign or extend Free, Standard and Pro access by uid or email.",
    icon: CreditCard,
  },
  {
    href: "/admin/audit",
    label: "Audit Logs",
    description: "Inspect the latest-first planAuditLogs trail for every change.",
    icon: ScrollText,
  },
] as const;

function OverviewContent() {
  return (
    <>
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
          <ShieldCheck size={13} aria-hidden="true" />
          Admin overview
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Vexora admin panel
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
          One unlocked session covers contact tickets, manual plan assignments
          and the plan audit trail. The admin key was exchanged for an
          HttpOnly, SameSite=Lax cookie signed by the server. Press
          <kbd className="mx-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            Ctrl/⌘ K
          </kbd>
          to jump anywhere.
        </p>
      </div>

      <div className="mt-6">
        <OpsHealthStrip />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group rounded-2xl border border-white/10 bg-zinc-900/60 p-5 shadow-xl shadow-black/20 backdrop-blur-xl transition-colors hover:border-amber-400/30 hover:bg-zinc-900/80"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/20 bg-amber-400/10 text-amber-300">
                <Icon size={18} aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-base font-semibold text-white group-hover:text-amber-100">
                {item.label}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {item.description}
              </p>
            </Link>
          );
        })}
      </div>

      <div className="mt-6">
        <PlanAuditLogsPanel
          limit={5}
          title="Latest plan activity"
          description="The five most recent planAuditLogs entries, newest first."
        />
      </div>
    </>
  );
}

export function AdminOverview() {
  return (
    <AdminShell active="overview">
      <OverviewContent />
    </AdminShell>
  );
}
