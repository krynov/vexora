import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { claimWebhookEvent, eventStorageId } from "./webhook-store";

function fakeDb(options: { existing?: boolean } = {}) {
  const writes: Array<Record<string, unknown>> = [];
  const transactionSet = vi.fn(
    (_ref: unknown, data: Record<string, unknown>) => {
      writes.push(data);
    }
  );
  const docSet = vi.fn(async (data: Record<string, unknown>) => {
    writes.push(data);
  });
  const docDelete = vi.fn(async () => {});
  const ref = { id: "storage-id", set: docSet, delete: docDelete };
  const doc = vi.fn(() => ref);
  const collection = vi.fn(() => ({ doc }));
  const db = {
    collection,
    runTransaction: vi.fn(async (fn: (transaction: unknown) => Promise<boolean>) =>
      fn({
        get: vi.fn(async () => ({ exists: options.existing === true })),
        set: transactionSet,
      })
    ),
  };
  return {
    db: db as unknown as Firestore,
    writes,
    collection,
    doc,
    docSet,
    docDelete,
    transactionSet,
  };
}

const originalUrl = process.env.UPSTASH_REDIS_REST_URL;
const originalToken = process.env.UPSTASH_REDIS_REST_TOKEN;

beforeAll(() => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

afterAll(() => {
  if (originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
  else process.env.UPSTASH_REDIS_REST_URL = originalUrl;
  if (originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
  else process.env.UPSTASH_REDIS_REST_TOKEN = originalToken;
});

describe("claimWebhookEvent provider namespacing", () => {
  it("defaults to the lemonsqueezy provider for existing data", async () => {
    const fake = fakeDb();
    const claim = await claimWebhookEvent("evt-legacy", {
      db: fake.db,
      now: 1234,
    });
    expect(claim.status).toBe("claimed");
    expect(fake.collection).toHaveBeenCalledWith("webhookEvents");
    expect(fake.doc).toHaveBeenCalledWith(eventStorageId("evt-legacy"));
    expect(fake.writes[0]).toEqual({
      id: eventStorageId("evt-legacy"),
      provider: "lemonsqueezy",
      eventId: "evt-legacy",
      status: "processing",
      receivedAt: 1234,
      processedAt: null,
    });

    if (claim.status === "claimed") {
      await claim.complete({ eventName: "subscription_created", outcome: "applied" });
    }
    expect(fake.docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "processed",
        processedAt: expect.any(Number),
        eventName: "subscription_created",
        outcome: "applied",
      }),
      { merge: true }
    );
  });

  it("records the kelviq provider when requested and reports duplicates", async () => {
    const fake = fakeDb();
    const claim = await claimWebhookEvent("evt-kelviq", {
      db: fake.db,
      now: 5678,
      provider: "kelviq",
    });
    expect(claim.status).toBe("claimed");
    expect(fake.writes[0]).toMatchObject({
      provider: "kelviq",
      eventId: "evt-kelviq",
      status: "processing",
      receivedAt: 5678,
    });

    if (claim.status === "claimed") await claim.release();
    expect(fake.docDelete).toHaveBeenCalledOnce();

    const existing = fakeDb({ existing: true });
    const duplicate = await claimWebhookEvent("evt-kelviq", {
      db: existing.db,
      provider: "kelviq",
    });
    expect(duplicate).toEqual({
      status: "duplicate",
      backend: "firestore",
      storageId: eventStorageId("evt-kelviq"),
    });
    expect(existing.writes).toHaveLength(0);
  });

  it("reports unavailable when no database is provided and returns a stable storage id", async () => {
    const missing = await claimWebhookEvent("evt-missing", {
      db: null,
      provider: "kelviq",
    });
    expect(missing).toEqual({
      status: "unavailable",
      storageId: eventStorageId("evt-missing"),
    });
    expect(eventStorageId("evt-missing")).toBe(eventStorageId("evt-missing"));
    expect(eventStorageId("evt-missing")).toMatch(/^[a-f0-9]{64}$/);
  });
});
