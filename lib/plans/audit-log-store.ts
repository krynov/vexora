import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  clampPlanAuditLogLimit,
  parsePlanAuditLog,
  PLAN_AUDIT_LOGS_COLLECTION,
  type PlanAuditLog,
} from "./audit-log";

export interface ListPlanAuditLogsOptions {
  limit?: number;
  /** Injectable Firestore instance for tests. */
  db?: Firestore | null;
}

export type ListPlanAuditLogsResult =
  | { ok: true; logs: PlanAuditLog[] }
  | { ok: false; status: 503; code: string; error: string };

/** Read recent plan audit-log entries, newest first. */
export async function listPlanAuditLogs(
  options: ListPlanAuditLogsOptions = {}
): Promise<ListPlanAuditLogsResult> {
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

  const limit = clampPlanAuditLogLimit(options.limit);
  try {
    const snapshot = await db
      .collection(PLAN_AUDIT_LOGS_COLLECTION)
      .orderBy("createdAt", "desc")
      .limit(limit)
      .get();

    const logs = snapshot.docs
      .map((doc) => parsePlanAuditLog(doc.id, doc.data()))
      .filter((log): log is PlanAuditLog => log !== null)
      .sort((a, b) => b.createdAt - a.createdAt);

    return { ok: true, logs };
  } catch (error) {
    console.error(
      "[plans] audit log read failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      status: 503,
      code: "audit_log_unavailable",
      error: "Couldn't load plan audit logs right now. Try again in a moment.",
    };
  }
}
