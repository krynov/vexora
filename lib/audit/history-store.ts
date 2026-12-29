import { randomUUID } from "node:crypto";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { AuditResult } from "./types";
import { getAdminDb } from "@/lib/firebase/admin";
import { summariseAudit, type AuditSource, type AuditSummary } from "./history";
import { attachSnapshot } from "./snapshot";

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

  // Compare against the newest stored scan of the same host so the live
  // response can report drift (`snapshotHash` / `previousSnapshotHash`). The
  // lookup is best-effort: no baseline simply means an explicit baseline delta.
  let previous: AuditResult | null = null;
  try {
    const recent = await db
      .collection("users")
      .doc(uid)
      .collection("auditResults")
      .orderBy("createdAt", "desc")
      .limit(20)
      .get();
    for (const doc of recent.docs) {
      const candidate = (doc.data() as { result?: AuditResult } | undefined)?.result;
      if (candidate && candidate.hostname === result.hostname) {
        previous = candidate;
        break;
      }
    }
  } catch {
    previous = null;
  }

  const enriched = attachSnapshot(result, previous);
  // Mutate the caller's result so the live API response carries the same
  // snapshot hash and delta that were persisted.
  Object.assign(result, {
    snapshotHash: enriched.snapshotHash,
    previousSnapshotHash: enriched.previousSnapshotHash,
    snapshotDelta: enriched.snapshotDelta,
  });

  const summary = summariseAudit(id, enriched, source);
  // Firestore rejects `undefined` field values (e.g. a fix without a diff), so
  // round-trip through JSON to drop them before writing.
  const storable = JSON.parse(JSON.stringify(enriched)) as AuditResult;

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
