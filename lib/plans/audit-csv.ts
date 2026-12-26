import type { PlanAuditLog } from "./audit-log";

/**
 * CSV export for plan audit logs.
 *
 * Pure and client-safe: the `/admin/audit` explorer exports the currently
 * filtered (not just visible) rows. Cells follow RFC 4180 quoting and text
 * values that a spreadsheet would treat as formulas are prefixed with `'`.
 */

export const PLAN_AUDIT_CSV_COLUMNS = [
  "id",
  "createdAt",
  "uid",
  "action",
  "source",
  "actor",
  "ticketRef",
  "eventId",
  "beforePlan",
  "beforeEffectivePlan",
  "beforePlanExpiresAt",
  "beforeBillingProvider",
  "beforeExpired",
  "afterPlan",
  "afterPlanExpiresAt",
  "afterBillingProvider",
  "note",
] as const;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let cell = typeof value === "string" ? value : String(value);
  if (typeof value === "string" && FORMULA_PREFIX.test(cell)) {
    cell = `'${cell}`;
  }
  if (/[",\r\n]/.test(cell)) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

function isoOrEmpty(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "";
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/** Serialise audit logs (in the given order) to a CRLF-delimited CSV string. */
export function planAuditLogsToCsv(logs: readonly PlanAuditLog[]): string {
  const lines = [PLAN_AUDIT_CSV_COLUMNS.join(",")];
  for (const log of logs) {
    const cells: Array<string | number | boolean> = [
      log.id,
      isoOrEmpty(log.createdAt),
      log.uid,
      log.action,
      log.source,
      log.actor,
      log.ticketRef ?? "",
      log.eventId ?? "",
      log.before.plan,
      log.before.effectivePlan,
      isoOrEmpty(log.before.planExpiresAt),
      log.before.billingProvider,
      log.before.expired,
      log.after.plan,
      isoOrEmpty(log.after.planExpiresAt),
      log.after.billingProvider,
      log.note,
    ];
    lines.push(cells.map(csvCell).join(","));
  }
  return lines.join("\r\n");
}

/** Download filename, e.g. `vexora-plan-audit-2026-12-26.csv` (UTC date). */
export function auditCsvFilename(now: number = Date.now()): string {
  const date = new Date(now);
  const day = Number.isNaN(date.getTime())
    ? "export"
    : date.toISOString().slice(0, 10);
  return `vexora-plan-audit-${day}.csv`;
}
