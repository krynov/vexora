import { PLAN_IDS, type PlanId } from "./config";
import type { PlanAuditLog } from "./audit-log";

/**
 * Client-side filters for the `/admin/audit` explorer.
 *
 * Pure and dependency-free so the filtering rules can be unit-tested and the
 * audit page can narrow up to 100 freshly fetched `planAuditLogs` entries
 * without another round trip.
 */

export interface AuditLogFilters {
  /** Free-text match across ids, uid, action, source, actor, note and refs. */
  query: string;
  /** Exact action (lower-case), empty for all. */
  action: string;
  /** Matches entries where the before or after plan is this plan. */
  plan: "" | PlanId;
  /** Exact audit source (lower-case), empty for all. */
  source: string;
  /** Inclusive UTC calendar day (`YYYY-MM-DD`), empty for no lower bound. */
  from: string;
  /** Inclusive UTC calendar day (`YYYY-MM-DD`), empty for no upper bound. */
  to: string;
}

export const EMPTY_AUDIT_FILTERS: AuditLogFilters = {
  query: "",
  action: "",
  plan: "",
  source: "",
  from: "",
  to: "",
};

export type AuditLogFilterInput = Partial<
  Record<keyof AuditLogFilters, unknown>
> | null | undefined;

const PLAN_ID_SET = new Set<string>(PLAN_IDS);
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function text(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

/** Keep only a real UTC calendar day in `YYYY-MM-DD` form. */
export function normaliseAuditDay(value: unknown): string {
  if (typeof value !== "string") return "";
  const day = value.trim();
  if (!DAY_PATTERN.test(day)) return "";
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10) === day ? day : "";
}

/** Normalise arbitrary filter input (unknown keys, casing, bad dates). */
export function normaliseAuditLogFilters(
  input: AuditLogFilterInput
): AuditLogFilters {
  const record = input && typeof input === "object" ? input : {};
  const planRaw =
    typeof record.plan === "string" ? record.plan.trim().toLowerCase() : "";
  return {
    query: text(record.query, 200),
    action: text(record.action, 40).toLowerCase(),
    plan: PLAN_ID_SET.has(planRaw) ? (planRaw as PlanId) : "",
    source: text(record.source, 80).toLowerCase(),
    from: normaliseAuditDay(record.from),
    to: normaliseAuditDay(record.to),
  };
}

export function hasActiveAuditFilters(filters: AuditLogFilters): boolean {
  return countActiveAuditFilters(filters) > 0;
}

/** Number of individual filter controls currently narrowing the list. */
export function countActiveAuditFilters(filters: AuditLogFilters): number {
  const normalised = normaliseAuditLogFilters(filters);
  return (
    (normalised.query ? 1 : 0) +
    (normalised.action ? 1 : 0) +
    (normalised.plan ? 1 : 0) +
    (normalised.source ? 1 : 0) +
    (normalised.from ? 1 : 0) +
    (normalised.to ? 1 : 0)
  );
}

function searchableText(log: PlanAuditLog): string {
  return [
    log.id,
    log.uid,
    log.action,
    log.source,
    log.actor,
    log.note,
    log.ticketRef ?? "",
    log.eventId ?? "",
    log.before.plan,
    log.before.effectivePlan,
    log.before.billingProvider,
    log.after.plan,
    log.after.billingProvider,
  ]
    .join(" ")
    .toLowerCase();
}

/** Apply all active filters (AND semantics); order is preserved. */
export function filterPlanAuditLogs(
  logs: readonly PlanAuditLog[],
  filters: AuditLogFilterInput
): PlanAuditLog[] {
  const normalised = normaliseAuditLogFilters(filters);
  const tokens = normalised.query.toLowerCase().split(/\s+/).filter(Boolean);
  const hasFilters = hasActiveAuditFilters(normalised);
  if (!hasFilters) return [...logs];

  return logs.filter((log) => {
    if (normalised.action && log.action.toLowerCase() !== normalised.action) {
      return false;
    }
    if (normalised.source && log.source.toLowerCase() !== normalised.source) {
      return false;
    }
    if (
      normalised.plan &&
      log.after.plan !== normalised.plan &&
      log.before.plan !== normalised.plan &&
      log.before.effectivePlan !== normalised.plan
    ) {
      return false;
    }
    if (normalised.from || normalised.to) {
      const day = new Date(log.createdAt).toISOString().slice(0, 10);
      if (normalised.from && day < normalised.from) return false;
      if (normalised.to && day > normalised.to) return false;
    }
    if (tokens.length > 0) {
      const haystack = searchableText(log);
      if (!tokens.every((token) => haystack.includes(token))) return false;
    }
    return true;
  });
}

export interface AuditLogFilterOptions {
  actions: string[];
  sources: string[];
}

/** Distinct action/source values present in the loaded logs (sorted). */
export function auditLogFilterOptions(
  logs: readonly PlanAuditLog[]
): AuditLogFilterOptions {
  const actions = new Set<string>();
  const sources = new Set<string>();
  for (const log of logs) {
    const action = log.action.trim().toLowerCase();
    const source = log.source.trim().toLowerCase();
    if (action) actions.add(action);
    if (source) sources.add(source);
  }
  return {
    actions: [...actions].sort(),
    sources: [...sources].sort(),
  };
}
