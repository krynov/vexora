import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  DAY_MS,
  isPlanId,
  normalizePlanRecord,
  parsePlanExpiry,
  PLAN_ACCESS_DAYS,
  sanitizeBillingProvider,
  type BillingProvider,
  type NormalizedPlanRecord,
  type PaidPlanId,
  type PlanId,
  type StoredPlanFields,
} from "./config";
import { PLAN_AUDIT_LOGS_COLLECTION, type PlanAuditLog } from "./audit-log";

/**
 * Firestore-backed plan and entitlement helpers.
 *
 * User documents live at `users/{uid}` and carry three entitlement fields:
 *
 *   plan:             "free" | "growth" | "pro"    (default "free")
 *   planExpiresAt:    epoch milliseconds | null
 *   billingProvider:  short provider label ("none", "lemonsqueezy", "manual", ...)
 *
 * Clients never write these fields (Firestore rules deny user-document writes).
 * Every server path uses these helpers: reads auto-downgrade expired paid plans
 * back to free, and mutations write an audit-log entry in `planAuditLogs`.
 */

export interface UserPlanSnapshot {
  uid: string;
  /** Effective plan in force right now. */
  plan: PlanId;
  effectivePlan: PlanId;
  storedPlan: PlanId;
  /** Effective expiry (null for free / expired plans). */
  planExpiresAt: number | null;
  billingProvider: BillingProvider;
  expired: boolean;
  expiredPlan: PaidPlanId | null;
  /** False when Firebase Admin isn't configured (safe free fallback). */
  configured: boolean;
}

export function freePlanSnapshot(uid: string, configured = false): UserPlanSnapshot {
  return {
    uid,
    plan: "free",
    effectivePlan: "free",
    storedPlan: "free",
    planExpiresAt: null,
    billingProvider: "none",
    expired: false,
    expiredPlan: null,
    configured,
  };
}

export interface ReadUserPlanOptions {
  now?: number;
  /** Optional injected Firestore instance (used by tests). */
  db?: Firestore | null;
}

function snapshotFromNormalized(
  uid: string,
  normalized: NormalizedPlanRecord,
  configured: boolean
): UserPlanSnapshot {
  const effectivePlan = normalized.plan;
  return {
    uid,
    plan: effectivePlan,
    effectivePlan,
    storedPlan: normalized.expired ? "free" : normalized.storedPlan,
    planExpiresAt: effectivePlan === "free" ? null : normalized.planExpiresAt,
    billingProvider: normalized.billingProvider,
    expired: normalized.expired,
    expiredPlan: normalized.expiredPlan,
    configured,
  };
}

/**
 * Read a user's plan. Expired paid plans are atomically downgraded to free in
 * Firestore (best-effort) before the effective free entitlement is returned.
 */
export async function readUserPlan(
  uid: string,
  options: ReadUserPlanOptions = {}
): Promise<UserPlanSnapshot> {
  const now = options.now ?? Date.now();
  const db = options.db !== undefined ? options.db : await getAdminDb();
  if (!db) return freePlanSnapshot(uid, false);

  const ref = db.collection("users").doc(uid);
  let snapshot: DocumentSnapshot;
  try {
    snapshot = await ref.get();
  } catch {
    return freePlanSnapshot(uid, true);
  }

  const raw = snapshot.exists ? (snapshot.data() as StoredPlanFields | undefined) : undefined;
  const normalized = normalizePlanRecord(raw, now);

  if (normalized.expired) {
    // Auto-downgrade at expiry. If the write fails, the effective entitlement
    // is still free; the next read will retry the cleanup.
    try {
      await ref.set(
        {
          plan: "free",
          planExpiresAt: null,
          billingProvider: "none",
          updatedAt: now,
        },
        { merge: true }
      );
    } catch {
      // Best-effort: never unlock a paid plan because cleanup failed.
    }
    return {
      uid,
      plan: "free",
      effectivePlan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: true,
      expiredPlan: normalized.expiredPlan,
      configured: true,
    };
  }

  return snapshotFromNormalized(uid, normalized, true);
}

export async function getEffectivePlan(
  uid: string,
  options: ReadUserPlanOptions = {}
): Promise<PlanId> {
  return (await readUserPlan(uid, options)).effectivePlan;
}

export type PeekUserPlanResult =
  | {
      ok: true;
      /** False when `users/{uid}` has no document yet (assigning will create it). */
      userExists: boolean;
      /** Effective plan resolution; the stored record is never mutated. */
      snapshot: UserPlanSnapshot;
      normalized: NormalizedPlanRecord;
    }
  | {
      ok: false;
      status: 503;
      code: "plan_store_unavailable" | "plan_read_failed";
      error: string;
    };

/**
 * Read-only plan resolution for the admin preview. Unlike `readUserPlan` this
 * never writes an expiry auto-downgrade to Firestore, so inspecting an account
 * cannot change it.
 */
export async function peekUserPlan(
  uid: string,
  options: ReadUserPlanOptions = {}
): Promise<PeekUserPlanResult> {
  const now = options.now ?? Date.now();
  const db = options.db !== undefined ? options.db : await getAdminDb();
  if (!db) {
    return {
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
      error:
        "Plan storage isn't configured on this deployment (Firebase Admin SDK missing).",
    };
  }

  let snapshot: DocumentSnapshot;
  try {
    snapshot = await db.collection("users").doc(uid).get();
  } catch (error) {
    console.error(
      "[plans] preview read failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      status: 503,
      code: "plan_read_failed",
      error: "Couldn't read this user's plan right now. Try again in a moment.",
    };
  }

  const raw = snapshot.exists
    ? (snapshot.data() as StoredPlanFields | undefined)
    : undefined;
  const normalized = normalizePlanRecord(raw, now);
  return {
    ok: true,
    userExists: snapshot.exists,
    snapshot: snapshotFromNormalized(uid, normalized, true),
    normalized,
  };
}

export interface UserPlanChangeInput {
  uid: string;
  plan: PlanId;
  /** Exact expiry in epoch ms. Null means no expiry (free plans). */
  planExpiresAt?: number | null;
  /** Extend from the current active expiry (or now) by this many days. */
  extendDays?: number;
  billingProvider?: string;
  note?: string;
  /** Optional contact-ticket reference, e.g. `VX-FA6D97`. */
  ticketRef?: string;
  actor?: string;
  source?: string;
  action?: string;
  eventId?: string;
}

export type UserPlanChangeResult =
  | {
      ok: true;
      uid: string;
      action: string;
      plan: PlanId;
      planExpiresAt: number | null;
      billingProvider: BillingProvider;
      previous: PlanAuditLog["before"];
      logId: string;
    }
  | {
      ok: false;
      status: 400 | 503;
      code: string;
      error: string;
    };

/**
 * Pure expiry calculation for admin assignment / extension and webhook writes.
 */
export function computeNextPlanExpiry(
  input: {
    plan: PlanId;
    existing: NormalizedPlanRecord;
    planExpiresAt?: number | null;
    extendDays?: number;
  },
  now = Date.now()
): { plan: PlanId; planExpiresAt: number | null } {
  if (input.plan === "free") return { plan: "free", planExpiresAt: null };

  if (typeof input.extendDays === "number" && Number.isFinite(input.extendDays)) {
    const days = Math.max(1, Math.trunc(input.extendDays));
    const currentExpiry = input.existing.planExpiresAt;
    const keepsActivePlan =
      input.existing.plan === input.plan &&
      currentExpiry !== null &&
      currentExpiry > now;
    const base = keepsActivePlan ? currentExpiry : now;
    return { plan: input.plan, planExpiresAt: base + days * DAY_MS };
  }

  if (input.planExpiresAt !== undefined) {
    const parsed = parsePlanExpiry(input.planExpiresAt);
    if (parsed !== null) {
      if (parsed <= now) return { plan: "free", planExpiresAt: null };
      return { plan: input.plan, planExpiresAt: parsed };
    }
  }

  return { plan: input.plan, planExpiresAt: now + PLAN_ACCESS_DAYS * DAY_MS };
}

/**
 * Assign, extend or clear a user's plan and append an audit-log entry in the
 * same Firestore transaction. Creates `users/{uid}` when it doesn't exist yet,
 * so an operator can grant access before the user's first audit/report write.
 */
export async function applyUserPlanChange(
  input: UserPlanChangeInput,
  options: { now?: number; db?: Firestore | null } = {}
): Promise<UserPlanChangeResult> {
  const uid = typeof input.uid === "string" ? input.uid.trim() : "";
  if (!uid || uid.length > 128 || uid.includes("/")) {
    return { ok: false, status: 400, code: "invalid_uid", error: "A valid user uid is required." };
  }
  if (!isPlanId(input.plan)) {
    return { ok: false, status: 400, code: "invalid_plan", error: "Plan must be free, growth or pro." };
  }
  if (
    input.extendDays !== undefined &&
    (typeof input.extendDays !== "number" ||
      !Number.isFinite(input.extendDays) ||
      !Number.isInteger(input.extendDays) ||
      input.extendDays < 1 ||
      input.extendDays > 3_650)
  ) {
    return {
      ok: false,
      status: 400,
      code: "invalid_extend_days",
      error: "extendDays must be a whole number between 1 and 3650.",
    };
  }

  const now = options.now ?? Date.now();
  const db = options.db !== undefined ? options.db : await getAdminDb();
  if (!db) {
    return {
      ok: false,
      status: 503,
      code: "plan_store_unavailable",
      error: "Plan storage isn't configured on this deployment (Firebase Admin SDK missing).",
    };
  }

  const userRef = db.collection("users").doc(uid);
  const logRef = db.collection(PLAN_AUDIT_LOGS_COLLECTION).doc();

  try {
    return await db.runTransaction<UserPlanChangeResult>(async (transaction) => {
      const snapshot = await transaction.get(userRef);
      const raw = snapshot.exists
        ? (snapshot.data() as StoredPlanFields | undefined)
        : undefined;
      const existing = normalizePlanRecord(raw, now);

      const computed = computeNextPlanExpiry(
        {
          plan: input.plan,
          existing,
          planExpiresAt: input.planExpiresAt,
          extendDays: input.extendDays,
        },
        now
      );

      const action =
        input.action ??
        (typeof input.extendDays === "number"
          ? "extend"
          : computed.plan === "free"
            ? "downgrade"
            : existing.plan === "free"
              ? "assign"
              : existing.plan === computed.plan
                ? "renew"
                : "change");

      const billingProvider =
        computed.plan === "free"
          ? "none"
          : sanitizeBillingProvider(input.billingProvider, "manual");

      const before: PlanAuditLog["before"] = {
        plan: existing.storedPlan,
        effectivePlan: existing.plan,
        planExpiresAt: existing.planExpiresAt,
        billingProvider: existing.billingProvider,
        expired: existing.expired,
      };
      const after: PlanAuditLog["after"] = {
        plan: computed.plan,
        planExpiresAt: computed.planExpiresAt,
        billingProvider,
      };

      const log: PlanAuditLog = {
        id: logRef.id,
        uid,
        action,
        source: input.source?.trim().slice(0, 80) || "admin_api",
        actor: input.actor?.trim().slice(0, 80) || "admin_api",
        note: input.note?.trim().slice(0, 500) || "",
        ticketRef: input.ticketRef?.trim().slice(0, 32) || null,
        eventId: input.eventId?.trim().slice(0, 256) || null,
        before,
        after,
        createdAt: now,
      };

      transaction.set(
        userRef,
        {
          plan: after.plan,
          planExpiresAt: after.planExpiresAt,
          billingProvider: after.billingProvider,
          updatedAt: now,
        },
        { merge: true }
      );
      transaction.set(logRef, log);

      return {
        ok: true as const,
        uid,
        action,
        plan: after.plan,
        planExpiresAt: after.planExpiresAt,
        billingProvider: after.billingProvider,
        previous: before,
        logId: log.id,
      };
    });
  } catch (error) {
    console.error(
      "[plans] update failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      status: 503,
      code: "plan_update_failed",
      error: "Couldn't update the plan right now. Try again.",
    };
  }
}
