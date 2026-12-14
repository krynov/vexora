import { randomUUID } from "node:crypto";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { AuditResult } from "./types";
import { getAdminDb } from "@/lib/firebase/admin";
import { summariseAudit, type AuditSource, type AuditSummary } from "./history";

/**
 * Firestore layout for audit history (all writes go through the Admin SDK):
 *
 *   users/{uid}/audits/{auditId}        -> AuditSummary (small, list-friendly)
 *   users/{uid}/auditResults/{auditId}  -> { result: AuditResult } (heavy)
 *
 * Rules allow a signed-in owner to read these collections but never to write
 * them, so history can't be forged from the browser.
 */

export interface RecordedAudit {
  id: string;
  summary: AuditSummary;
}

export async function recordAudit(
  uid: string,
  result: AuditResult,
  source: AuditSource
): Promise<RecordedAudit | null> {
  const db = await getAdminDb();
  if (!db) return null;

  const id = randomUUID();
  const summary = summariseAudit(id, result, source);
  // Firestore rejects `undefined` field values (e.g. a fix without a diff), so
  // round-trip through JSON to drop them before writing.
  const storable = JSON.parse(JSON.stringify(result)) as AuditResult;

  try {
    const batch = db.batch();
    batch.set(db.collection("users").doc(uid).collection("audits").doc(id), summary);
    batch.set(
      db.collection("users").doc(uid).collection("auditResults").doc(id),
      { result: storable, uid, createdAt: summary.createdAt }
    );
    await batch.commit();
    return { id, summary };
  } catch {
    // History is a nice-to-have: never fail the audit because storage hiccuped.
    return null;
  }
}

export async function listAuditSummaries(
  uid: string,
  limit = 50
): Promise<AuditSummary[]> {
  const db = await getAdminDb();
  if (!db) return [];

  const snapshot = await db
    .collection("users")
    .doc(uid)
    .collection("audits")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return snapshot.docs.map((doc: QueryDocumentSnapshot) => doc.data() as AuditSummary);
}

export async function getAuditSummary(
  uid: string,
  id: string
): Promise<AuditSummary | null> {
  const db = await getAdminDb();
  if (!db) return null;

  const doc = await db
    .collection("users")
    .doc(uid)
    .collection("audits")
    .doc(id)
    .get();

  if (!doc.exists) return null;
  return doc.data() as AuditSummary;
}

export async function getAuditResult(
  uid: string,
  id: string
): Promise<AuditResult | null> {
  const db = await getAdminDb();
  if (!db) return null;

  const doc = await db
    .collection("users")
    .doc(uid)
    .collection("auditResults")
    .doc(id)
    .get();

  if (!doc.exists) return null;
  const data = doc.data() as { result?: AuditResult } | undefined;
  return data?.result ?? null;
}
