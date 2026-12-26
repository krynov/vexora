"use client";

import { ScrollText } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { PlanAuditLogsPanel } from "@/components/admin/plan-logs";

function AuditContent() {
  return (
    <>
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
          <ScrollText size={13} aria-hidden="true" />
          Audit Logs
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Plan audit trail
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
          Recent <code className="font-mono text-xs text-slate-300">planAuditLogs</code>{" "}
          entries, newest first. Every manual assignment or extension, payment
          webhook and automatic downgrade records before/after state, actor,
          source, optional ticket reference and note.
        </p>
      </div>

      <div className="mt-6">
        <PlanAuditLogsPanel
          limit={50}
          title="Recent plan audit logs"
          description="Read directly from Firestore planAuditLogs ordered by createdAt descending. Filter by text, action, plan, source or UTC day, then export the filtered rows as CSV."
          filterable
        />
      </div>
    </>
  );
}

export function AdminAudit() {
  return (
    <AdminShell active="audit">
      <AuditContent />
    </AdminShell>
  );
}
