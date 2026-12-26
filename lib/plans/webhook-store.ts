import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * Idempotency store for provider webhooks.
 *
 * Uses Firestore (`webhookEvents/{hash(eventId)}`) as the durable source of
 * truth and Upstash Redis as an optional fast NX lock when configured. Both
 * live on the existing Firebase + Upstash infrastructure; no other database is
 * involved. Claims are released on handler failure so the provider can retry.
 */

export type WebhookProvider = "lemonsqueezy" | "kelviq";

const WEBHOOK_TTL_SECONDS = 60 * 60 * 24 * 30;

export function eventStorageId(eventId: string): string {
  return createHash("sha256").update(eventId, "utf8").digest("hex");
}

function normalizeProvider(provider: unknown): WebhookProvider {
  return provider === "kelviq" ? "kelviq" : "lemonsqueezy";
}

function redisKey(provider: WebhookProvider, storageId: string): string {
  return `webhook:${provider}:${storageId}`;
}

let redisClient: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redisClient = null;
    return null;
  }
  try {
    redisClient = new Redis({ url, token });
  } catch {
    redisClient = null;
  }
  return redisClient;
}

export type WebhookClaim =
  | {
      status: "claimed";
      backend: "firestore" | "redis" | "redis+firestore";
      storageId: string;
      complete: (extra?: Record<string, unknown>) => Promise<void>;
      release: () => Promise<void>;
    }
  | {
      status: "duplicate";
      backend: "firestore" | "redis" | "redis+firestore";
      storageId: string;
    }
  | { status: "unavailable"; storageId: string };

export interface ClaimWebhookOptions {
  now?: number;
  db?: Firestore | null;
  /** Signing provider namespace; defaults to `lemonsqueezy` for existing data. */
  provider?: WebhookProvider;
}

export async function claimWebhookEvent(
  eventId: string,
  options: ClaimWebhookOptions = {}
): Promise<WebhookClaim> {
  const provider = normalizeProvider(options.provider);
  const storageId = eventStorageId(eventId);
  const now = options.now ?? Date.now();
  const redis = getRedis();
  let redisClaimed = false;

  if (redis) {
    try {
      const set = await redis.set(redisKey(provider, storageId), "processing", {
        nx: true,
        ex: WEBHOOK_TTL_SECONDS,
      });
      if (set === null) {
        return { status: "duplicate", backend: "redis", storageId };
      }
      redisClaimed = true;
    } catch {
      // Redis hiccup: fall through to the durable Firestore claim.
    }
  }

  const db = options.db !== undefined ? options.db : await getAdminDb();
  if (!db) {
    if (redisClaimed && redis) {
      await redis.del(redisKey(provider, storageId)).catch(() => {});
    }
    return { status: "unavailable", storageId };
  }

  const ref = db.collection("webhookEvents").doc(storageId);
  try {
    const claimed = await db.runTransaction<boolean>(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (snapshot.exists) return false;
      transaction.set(ref, {
        id: storageId,
        provider,
        eventId,
        status: "processing",
        receivedAt: now,
        processedAt: null,
      });
      return true;
    });

    if (!claimed) {
      if (redisClaimed && redis) {
        await redis.set(redisKey(provider, storageId), "processed", { ex: WEBHOOK_TTL_SECONDS }).catch(() => {});
      }
      return {
        status: "duplicate",
        backend: redisClaimed ? "redis+firestore" : "firestore",
        storageId,
      };
    }

    const backend: "firestore" | "redis+firestore" = redisClaimed
      ? "redis+firestore"
      : "firestore";

    return {
      status: "claimed",
      backend,
      storageId,
      complete: async (extra: Record<string, unknown> = {}) => {
        await ref
          .set(
            {
              status: "processed",
              processedAt: Date.now(),
              ...extra,
            },
            { merge: true }
          )
          .catch(() => {});
        if (redis && redisClaimed) {
          await redis
            .set(redisKey(provider, storageId), "processed", { ex: WEBHOOK_TTL_SECONDS })
            .catch(() => {});
        }
      },
      release: async () => {
        await ref.delete().catch(() => {});
        if (redis && redisClaimed) {
          await redis.del(redisKey(provider, storageId)).catch(() => {});
        }
      },
    };
  } catch {
    if (redisClaimed && redis) {
      await redis.del(redisKey(provider, storageId)).catch(() => {});
      // Redis-only lock was acquired, but without Firestore we cannot safely
      // mutate the entitlement; report unavailable so the webhook retries.
    }
    return { status: "unavailable", storageId };
  }
}
