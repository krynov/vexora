"use client";

import type { AuditResult } from "@/lib/audit/types";
import type { AuditSummary } from "@/lib/audit/history";
import { isFirebaseConfigured } from "@/lib/auth/provider";

/**
 * Browser-side reads for the dashboard.
 *
 * Writes are server-only (Admin SDK). Firestore rules allow an owner to read
 * `users/{uid}/audits` and `users/{uid}/auditResults`, so these helpers only
 * ever read the signed-in person's own history.
 */

async function firestore() {
  if (!isFirebaseConfigured()) return null;
  const [{ db }, fs] = await Promise.all([
    import("@/lib/firebase"),
    import("firebase/firestore"),
  ]);
  return { db, fs };
}

export function isHistoryAvailable(): boolean {
  return isFirebaseConfigured();
}

export async function listMyAudits(uid: string, limit = 50): Promise<AuditSummary[]> {
  const ctx = await firestore();
  if (!ctx) return [];

  const { db, fs } = ctx;
  const query = fs.query(
    fs.collection(db, "users", uid, "audits"),
    fs.orderBy("createdAt", "desc"),
    fs.limit(limit)
  );
  const snapshot = await fs.getDocs(query);
  return snapshot.docs.map((doc) => doc.data() as AuditSummary);
}

export async function getMyAudit(
  uid: string,
  id: string
): Promise<{ summary: AuditSummary; result: AuditResult } | null> {
  const ctx = await firestore();
  if (!ctx) return null;

  const { db, fs } = ctx;
  const [summaryDoc, resultDoc] = await Promise.all([
    fs.getDoc(fs.doc(db, "users", uid, "audits", id)),
    fs.getDoc(fs.doc(db, "users", uid, "auditResults", id)),
  ]);

  if (!summaryDoc.exists() || !resultDoc.exists()) return null;

  const summary = summaryDoc.data() as AuditSummary;
  const data = resultDoc.data() as { result?: AuditResult } | undefined;
  if (!data?.result) return null;

  return { summary, result: data.result };
}
