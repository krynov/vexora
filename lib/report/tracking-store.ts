import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { decodeShare, encodeShare, type SharedReport } from "./share";
import { isTrackingIdFormat } from "./tracking-shared";

/**
 * Persistent Tracking ID store (Firestore, Admin SDK only).
 *
 * Layout: `trackingIds/{trackingId}` holds the sanitised shared scorecard and
 * compact snapshot delta, who minted it (when signed in) and when. Firestore
 * rules deny every browser read/write; the public lookup route returns only
 * the already-public `SharedReport` payload for a valid tracking ID.
 */

export const TRACKING_IDS_COLLECTION = "trackingIds";

export interface TrackedReportRecord {
  id: string;
  payload: SharedReport;
  /** Owner uid when the share was created from a signed-in session. */
  uid: string | null;
  /** Epoch milliseconds. */
  createdAt: number;
}

export interface TrackingStore {
  save(record: TrackedReportRecord): Promise<void>;
  get(id: string): Promise<TrackedReportRecord | null>;
}

/** Validate and sanitise a Firestore document before trusting it. */
export function parseTrackedRecord(value: unknown): TrackedReportRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (!isTrackingIdFormat(data.id)) return null;
  if (typeof data.createdAt !== "number" || !Number.isFinite(data.createdAt)) return null;
  if (!data.payload || typeof data.payload !== "object") return null;

  // Round-trip through the same encoder/decoder the share link uses so a
  // stored payload can never widen what the shared scorecard exposes.
  let payload: SharedReport | null = null;
  try {
    payload = decodeShare(encodeShare(data.payload as SharedReport));
  } catch {
    payload = null;
  }
  if (!payload) return null;

  return {
    id: data.id,
    payload,
    uid: typeof data.uid === "string" && data.uid.trim() ? data.uid.trim().slice(0, 128) : null,
    createdAt: data.createdAt,
  };
}

export function createFirestoreTrackingStore(db: Firestore): TrackingStore {
  const collection = db.collection(TRACKING_IDS_COLLECTION);

  return {
    async save(record) {
      await collection.doc(record.id).set({
        id: record.id,
        payload: record.payload,
        uid: record.uid,
        createdAt: record.createdAt,
      });
    },
    async get(id) {
      const snapshot = await collection.doc(id).get();
      if (!snapshot.exists) return null;
      const record = parseTrackedRecord(snapshot.data());
      return record && record.id === id ? record : null;
    },
  };
}

/** Firestore-backed tracking store, or null when Admin storage is absent. */
export async function getTrackingStore(): Promise<TrackingStore | null> {
  const db = await getAdminDb();
  return db ? createFirestoreTrackingStore(db) : null;
}
