import type { BillingProvider, PlanId } from "./config";
import { normalizePlanId, parsePlanExpiry, sanitizeBillingProvider } from "./config";

/**
 * Shared shape and defensive parser for `planAuditLogs` documents.
 *
 * Kept free of Firestore imports so the admin UI can type and validate the
 * list response without pulling the Admin SDK into a client bundle.
 */

export const PLAN_AUDIT_LOGS_COLLECTION = "planAuditLogs";
export const PLAN_AUDIT_LOG_DEFAULT_LIMIT = 25;
export const PLAN_AUDIT_LOG_MAX_LIMIT = 100;

export interface PlanAuditLog {
  id: string;
  uid: string;
  action: string;
  source: string;
  actor: string;
  note: string;
  ticketRef: string | null;
  eventId: string | null;
  before: {
    plan: PlanId;
    effectivePlan: PlanId;
    planExpiresAt: number | null;
    billingProvider: BillingProvider;
    expired: boolean;
  };
  after: {
    plan: PlanId;
    planExpiresAt: number | null;
    billingProvider: BillingProvider;
  };
  createdAt: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

/** Validate a Firestore audit-log document; returns null for malformed rows. */
export function parsePlanAuditLog(idValue: unknown, value: unknown): PlanAuditLog | null {
  const id = typeof idValue === "string" ? idValue.trim() : "";
  if (!id) return null;

  const data = asRecord(value);
  if (!data) return null;

  const uid = readText(data.uid, 128);
  if (!uid || uid.includes("/")) return null;

  const createdAt = parsePlanExpiry(data.createdAt);
  if (createdAt === null) return null;

  const before = asRecord(data.before);
  const after = asRecord(data.after);
  if (!before || !after) return null;

  const rawTicketRef = readText(data.ticketRef, 32).toUpperCase();
  const ticketRef = /^VX-[0-9A-F]{6}$/.test(rawTicketRef) ? rawTicketRef : null;

  return {
    id,
    uid,
    action: readText(data.action, 40) || "update",
    source: readText(data.source, 80),
    actor: readText(data.actor, 80),
    note: readText(data.note, 500),
    ticketRef,
    eventId: readText(data.eventId, 256) || null,
    before: {
      plan: normalizePlanId(before.plan),
      effectivePlan: normalizePlanId(before.effectivePlan ?? before.plan),
      planExpiresAt: parsePlanExpiry(before.planExpiresAt),
      billingProvider: sanitizeBillingProvider(before.billingProvider, "none"),
      expired: before.expired === true,
    },
    after: {
      plan: normalizePlanId(after.plan),
      planExpiresAt: parsePlanExpiry(after.planExpiresAt),
      billingProvider: sanitizeBillingProvider(after.billingProvider, "none"),
    },
    createdAt,
  };
}

/** Clamp a requested audit-log page size to the supported range. */
export function clampPlanAuditLogLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return PLAN_AUDIT_LOG_DEFAULT_LIMIT;
  }
  return Math.min(
    PLAN_AUDIT_LOG_MAX_LIMIT,
    Math.max(1, Math.trunc(limit))
  );
}
