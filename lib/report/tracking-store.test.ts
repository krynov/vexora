import { describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import type { SharedReport } from "./share";
import {
  TRACKING_IDS_COLLECTION,
  createFirestoreTrackingStore,
  parseTrackedRecord,
  type TrackedReportRecord,
} from "./tracking-store";
import { createTrackingId } from "./tracking";

const payload: SharedReport = {
  v: 1,
  u: "https://example.com/",
  h: "example.com",
  s: 8.4,
  d: "2026-01-01T00:00:00.000Z",
  c: [{ i: "seo", t: "SEO", s: 8.5 }],
  f: [{ t: "Add canonical", r: "Point the canonical tag at the final URL." }],
  sh: "a".repeat(64),
  ph: null,
  dt: {
    b: 1,
    c: 0,
    sd: 0,
    ad: 0,
    rs: 0,
    s: "Baseline snapshot: no earlier audit of this host is stored yet.",
  },
};

const id = createTrackingId();
const record: TrackedReportRecord = {
  id,
  payload,
  uid: "user-123",
  createdAt: 1_800_000_000_000,
};

describe("tracking record parsing", () => {
  it("accepts a stored record and round-trips only the public share fields", () => {
    const parsed = parseTrackedRecord({
      ...record,
      // Extra stored fields must never leak through the parser.
      email: "ada@example.com",
      internalNotes: "private",
      payload: { ...payload, extra: "drop me" },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.id).toBe(id);
    expect(parsed?.uid).toBe("user-123");
    expect(parsed?.createdAt).toBe(record.createdAt);
    expect(parsed?.payload).toEqual(payload);
    expect("email" in (parsed ?? {})).toBe(false);
    expect("internalNotes" in (parsed ?? {})).toBe(false);
    expect("extra" in (parsed?.payload ?? {})).toBe(false);
  });

  it("normalises blank or missing owner uids to null", () => {
    expect(parseTrackedRecord({ ...record, uid: "   " })?.uid).toBeNull();
    expect(parseTrackedRecord({ ...record, uid: null })?.uid).toBeNull();
    expect(parseTrackedRecord({ ...record, uid: 77 })?.uid).toBeNull();
    const withoutUid: Record<string, unknown> = { ...record };
    delete withoutUid.uid;
    expect(parseTrackedRecord(withoutUid)?.uid).toBeNull();
  });

  it("rejects malformed ids, timestamps, documents and payloads", () => {
    expect(parseTrackedRecord(null)).toBeNull();
    expect(parseTrackedRecord("nope")).toBeNull();
    expect(parseTrackedRecord([])).toBeNull();
    expect(parseTrackedRecord({ ...record, id: "vx_not-valid" })).toBeNull();
    expect(parseTrackedRecord({ ...record, createdAt: "yesterday" })).toBeNull();
    expect(parseTrackedRecord({ ...record, createdAt: Number.NaN })).toBeNull();
    expect(parseTrackedRecord({ ...record, payload: null })).toBeNull();
    expect(parseTrackedRecord({ ...record, payload: { v: 2 } })).toBeNull();
    expect(parseTrackedRecord({ ...record, payload: { ...payload, h: "" } })).toBeNull();
  });
});

describe("Firestore tracking store", () => {
  function fakeDb(existing: Record<string, unknown> | null = null) {
    const docs = new Map<string, Record<string, unknown>>();
    if (existing) docs.set(id, existing);
    const collectionNames: string[] = [];
    const db = {
      collection(name: string) {
        collectionNames.push(name);
        return {
          doc(docId: string) {
            return {
              async set(data: Record<string, unknown>) {
                docs.set(docId, { ...data });
              },
              async get() {
                const data = docs.get(docId);
                return {
                  exists: Boolean(data),
                  data: () => (data ? { ...data } : undefined),
                };
              },
            };
          },
        };
      },
    } as unknown as Firestore;
    return { db, docs, collectionNames };
  }

  it("saves to the server-only trackingIds collection and reads records back", async () => {
    const { db, docs, collectionNames } = fakeDb();
    const store = createFirestoreTrackingStore(db);

    await store.save(record);
    expect(collectionNames).toEqual([TRACKING_IDS_COLLECTION]);
    expect(docs.get(id)).toEqual({
      id,
      payload,
      uid: "user-123",
      createdAt: record.createdAt,
    });

    const loaded = await store.get(id);
    expect(loaded).toEqual(record);
  });

  it("returns null for missing, corrupt or mismatched documents", async () => {
    const emptyStore = createFirestoreTrackingStore(fakeDb().db);
    expect(await emptyStore.get(id)).toBeNull();

    const corrupt = createFirestoreTrackingStore(
      fakeDb({ id, payload: { v: 99 }, uid: null, createdAt: 1 }).db
    );
    expect(await corrupt.get(id)).toBeNull();

    // A document stored at one id but claiming another is rejected.
    const otherId = createTrackingId();
    const mismatch = createFirestoreTrackingStore(
      fakeDb({ ...record, id: otherId }).db
    );
    expect(await mismatch.get(id)).toBeNull();
  });
});
