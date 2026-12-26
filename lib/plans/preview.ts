import {
  DAY_MS,
  dailyAuditLimit,
  isPlanId,
  normalizePlanId,
  type PlanId,
} from "./config";

/**
 * Shared, client-safe shapes and parsers for the admin plan preview.
 *
 * The preview resolves a uid or account email to the stored plan, expiry and
 * today's shared audit usage before an operator submits a plan change. This
 * module deliberately imports only the pure plan config so the `/admin/plans`
 * panel can validate the API response without pulling Firestore or Redis into
 * the browser bundle.
 */

export type PreviewIdentifierKind = "email" | "uid";

export interface PreviewTarget {
  kind: PreviewIdentifierKind;
  value: string;
}

export type PreviewTargetResult =
  | { ok: true; target: PreviewTarget }
  | {
      ok: false;
      code: "invalid_identifier" | "invalid_email" | "invalid_uid";
      error: string;
    };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function classifyEmail(raw: string): PreviewTargetResult {
  const value = raw.trim().toLowerCase();
  if (value.length > 254 || !EMAIL_PATTERN.test(value)) {
    return {
      ok: false,
      code: "invalid_email",
      error: "Enter a valid email address.",
    };
  }
  return { ok: true, target: { kind: "email", value } };
}

function classifyUid(raw: string): PreviewTargetResult {
  const trimmed = raw.trim();
  if (
    trimmed.length > 128 ||
    trimmed.includes("/") ||
    trimmed === "." ||
    trimmed === ".."
  ) {
    return {
      ok: false,
      code: "invalid_uid",
      error: "A valid user uid or email is required (no slashes, max 128 chars).",
    };
  }
  return { ok: true, target: { kind: "uid", value: trimmed } };
}

/** Classify a raw uid/email input into the exact target the API will look up. */
export function classifyPreviewTarget(raw: unknown): PreviewTargetResult {
  if (typeof raw !== "string" || !raw.trim()) {
    return {
      ok: false,
      code: "invalid_identifier",
      error: "Enter a user uid or email address to preview.",
    };
  }

  const trimmed = raw.trim();
  return trimmed.includes("@") ? classifyEmail(trimmed) : classifyUid(trimmed);
}

/** Normalised preview target, or null when the input is missing or malformed. */
export function normalisePreviewTarget(raw: unknown): PreviewTarget | null {
  const result = classifyPreviewTarget(raw);
  return result.ok ? result.target : null;
}

/**
 * Read the preview target from query parameters. `identifier` is classified
 * generically (email when it contains @), while the explicit `email` and `uid`
 * parameters are validated as their own kind — `?email=not-an-email` is a 400
 * rather than being silently treated as a uid.
 */
export function parsePreviewQuery(params: {
  get(name: string): string | null;
}): PreviewTargetResult {
  const identifier = params.get("identifier");
  if (identifier !== null && identifier.trim() !== "") {
    return classifyPreviewTarget(identifier);
  }

  const email = params.get("email");
  if (email !== null && email.trim() !== "") {
    return classifyEmail(email);
  }

  const uid = params.get("uid");
  if (uid !== null && uid.trim() !== "") {
    return classifyUid(uid);
  }

  return classifyPreviewTarget("");
}

export type QuotaBackend = "redis" | "memory";

export interface PlanQuotaPreview {
  /** UTC day the usage belongs to (`YYYY-MM-DD`). */
  dayKey: string;
  /** Raw audits consumed today (may exceed the limit). */
  used: number;
  /** Shared daily limit for the effective plan (2 / 5 / 8). */
  limit: number;
  remaining: number;
  /** Epoch milliseconds of the next UTC-midnight reset. */
  resetAt: number;
  /** Where the usage was read from (`redis` = shared, `memory` = per-instance). */
  backend: QuotaBackend;
}

export interface PlanPreview {
  /** Normalised input used for the lookup (uid or lower-cased email). */
  identifier: string;
  identifierKind: PreviewIdentifierKind;
  uid: string;
  /** False when `users/{uid}` doesn't exist yet (assigning will create it). */
  userExists: boolean;
  /** Effective plan right now. */
  plan: PlanId;
  /** Plan stored on the user document (a paid plan can be expired). */
  storedPlan: PlanId;
  planExpiresAt: number | null;
  daysRemaining: number | null;
  expired: boolean;
  billingProvider: string;
  quota: PlanQuotaPreview;
  checkedAt: number;
}

export interface PlanPreviewSnapshot {
  plan: PlanId;
  storedPlan: PlanId;
  planExpiresAt: number | null;
  billingProvider: string;
  expired: boolean;
}

export function utcDayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Epoch milliseconds of the next 00:00 UTC after `now`. */
export function nextUtcMidnightMs(now: number): number {
  const date = new Date(now);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1
  );
}

/** Whole days left until expiry (0 once expired); null for no expiry. */
export function computeDaysRemaining(
  planExpiresAt: number | null,
  now: number
): number | null {
  if (
    planExpiresAt === null ||
    typeof planExpiresAt !== "number" ||
    !Number.isFinite(planExpiresAt)
  ) {
    return null;
  }
  return Math.max(0, Math.ceil((planExpiresAt - now) / DAY_MS));
}

export interface BuildPlanPreviewInput {
  target: PreviewTarget;
  uid: string;
  userExists: boolean;
  snapshot: PlanPreviewSnapshot;
  usage: { used: number; backend: QuotaBackend };
  now: number;
}

/** Assemble the read-only preview payload returned by the admin API. */
export function buildPlanPreview(input: BuildPlanPreviewInput): PlanPreview {
  const plan = normalizePlanId(input.snapshot.plan);
  const storedPlan = normalizePlanId(input.snapshot.storedPlan);
  // Keep the stored expiry even for an expired paid plan so the operator can
  // see when access lapsed (a still-Free account has no expiry).
  const planExpiresAt =
    storedPlan === "free" || input.snapshot.planExpiresAt === null
      ? null
      : input.snapshot.planExpiresAt;
  const limit = dailyAuditLimit(plan);
  const rawUsed =
    typeof input.usage.used === "number" && Number.isFinite(input.usage.used)
      ? Math.max(0, Math.trunc(input.usage.used))
      : 0;
  const billingProvider = input.snapshot.billingProvider.trim() || "none";

  return {
    identifier: input.target.value,
    identifierKind: input.target.kind,
    uid: input.uid,
    userExists: input.userExists,
    plan,
    storedPlan,
    planExpiresAt,
    daysRemaining: computeDaysRemaining(planExpiresAt, input.now),
    expired: input.snapshot.expired === true,
    billingProvider,
    quota: {
      dayKey: utcDayKey(input.now),
      used: rawUsed,
      limit,
      remaining: Math.max(0, limit - rawUsed),
      resetAt: nextUtcMidnightMs(input.now),
      backend: input.usage.backend === "redis" ? "redis" : "memory",
    },
    checkedAt: input.now,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function nonNegativeInt(value: unknown): number | null {
  const number = finiteNumber(value);
  return number === null ? null : Math.max(0, Math.trunc(number));
}

/**
 * Defensive parser for the preview API response (`{ ok, preview }` or a flat
 * preview object). Returns null for anything malformed.
 */
export function parsePlanPreviewResponse(value: unknown): PlanPreview | null {
  const envelope = asRecord(value);
  if (!envelope) return null;
  const raw = asRecord(envelope.preview) ?? envelope;

  const identifierKind = raw.identifierKind;
  if (identifierKind !== "email" && identifierKind !== "uid") return null;

  const identifier = typeof raw.identifier === "string" ? raw.identifier.trim() : "";
  const uid = typeof raw.uid === "string" ? raw.uid.trim() : "";
  if (!identifier || !uid) return null;

  if (!isPlanId(raw.plan) || !isPlanId(raw.storedPlan)) return null;
  const plan = normalizePlanId(raw.plan);
  const storedPlan = normalizePlanId(raw.storedPlan);

  const planExpiresAt = finiteNumber(raw.planExpiresAt);
  const daysRemaining = finiteNumber(raw.daysRemaining);
  const checkedAt = finiteNumber(raw.checkedAt);
  const quotaRaw = asRecord(raw.quota);
  if (!quotaRaw || checkedAt === null) return null;

  const limit = nonNegativeInt(quotaRaw.limit);
  const used = nonNegativeInt(quotaRaw.used);
  const remaining = nonNegativeInt(quotaRaw.remaining);
  const resetAt = finiteNumber(quotaRaw.resetAt);
  const backend = quotaRaw.backend;
  const dayKey = typeof quotaRaw.dayKey === "string" ? quotaRaw.dayKey.trim() : "";

  if (
    limit === null ||
    used === null ||
    remaining === null ||
    resetAt === null ||
    !dayKey ||
    (backend !== "redis" && backend !== "memory")
  ) {
    return null;
  }

  const billingProvider =
    typeof raw.billingProvider === "string" && raw.billingProvider.trim()
      ? raw.billingProvider.trim()
      : "none";

  return {
    identifier,
    identifierKind,
    uid,
    userExists: raw.userExists === true,
    plan,
    storedPlan,
    planExpiresAt,
    daysRemaining,
    expired: raw.expired === true,
    billingProvider,
    quota: { dayKey, used, limit, remaining, resetAt, backend },
    checkedAt,
  };
}
