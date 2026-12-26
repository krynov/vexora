import { Redis } from "@upstash/redis";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { readLemonWebhookSecret } from "@/lib/plans/lemonsqueezy";
import { readKelviqWebhookSecret } from "@/lib/plans/kelviq";
import type { HealthStatus, OpsHealth } from "./health-types";

/**
 * Server-only ops health checks for the `/admin` strip.
 *
 * Returns only coarse status labels, latency and the latest stored webhook
 * event timestamp/status. URLs, tokens, signing secrets and account details
 * are never included in the payload.
 */

export const WEBHOOK_EVENTS_COLLECTION = "webhookEvents";
export const REDIS_PING_TIMEOUT_MS = 2_500;

export interface OpsHealthOptions {
  env?: Record<string, string | undefined>;
  now?: number;
  /** Injected Firestore for tests (null = not configured). */
  db?: Firestore | null;
  /** Injected Redis ping for tests; resolves true when the server answers. */
  pingRedis?: (url: string, token: string, timeoutMs: number) => Promise<boolean>;
}

async function defaultPingRedis(
  url: string,
  token: string,
  timeoutMs: number
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const redis = new Redis({
      url,
      token,
      retry: false,
      signal: controller.signal,
    });
    const pong = await redis.ping();
    return pong === "PONG";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function readTimestamp(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

async function readLastWebhookEvent(
  db: Firestore
): Promise<{ receivedAt: number | null; status: string | null }> {
  const snapshot = await db
    .collection(WEBHOOK_EVENTS_COLLECTION)
    .orderBy("receivedAt", "desc")
    .limit(1)
    .get();
  const doc = snapshot.docs[0];
  if (!doc) return { receivedAt: null, status: null };
  const data = doc.data() as Record<string, unknown>;
  const status =
    typeof data.status === "string" && data.status.trim()
      ? data.status.trim().slice(0, 40)
      : null;
  return {
    receivedAt: readTimestamp(data.receivedAt) ?? readTimestamp(data.processedAt),
    status,
  };
}

/** Check Redis, payment webhook configuration and Firestore. */
export async function checkOpsHealth(
  options: OpsHealthOptions = {}
): Promise<OpsHealth> {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now();

  const redisUrl = env.UPSTASH_REDIS_REST_URL?.trim() ?? "";
  const redisToken = env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? "";
  let redisStatus: HealthStatus;
  let redisLatencyMs: number | null = null;

  if (!redisUrl || !redisToken) {
    redisStatus = "unconfigured";
  } else {
    const startedAt = Date.now();
    let reachable = false;
    try {
      const ping = options.pingRedis ?? defaultPingRedis;
      reachable = (await ping(redisUrl, redisToken, REDIS_PING_TIMEOUT_MS)) === true;
    } catch {
      reachable = false;
    }
    if (reachable) {
      redisStatus = "ok";
      redisLatencyMs = Math.max(0, Date.now() - startedAt);
    } else {
      redisStatus = "degraded";
    }
  }

  const signingConfigured =
    readLemonWebhookSecret(env) !== "" || readKelviqWebhookSecret(env) !== "";

  let db: Firestore | null;
  if (options.db !== undefined) {
    db = options.db;
  } else {
    try {
      db = await getAdminDb();
    } catch {
      db = null;
    }
  }

  let firestoreStatus: HealthStatus = db ? "ok" : "unconfigured";
  let lastEventAt: number | null = null;
  let lastEventStatus: string | null = null;

  if (db) {
    try {
      const latest = await readLastWebhookEvent(db);
      lastEventAt = latest.receivedAt;
      lastEventStatus = latest.status;
    } catch {
      firestoreStatus = "degraded";
    }
  }

  // Signing can be configured while the event store is unavailable; in that
  // case webhooks cannot be durably claimed, so report the pipeline degraded.
  const webhookStatus: HealthStatus = !signingConfigured
    ? "unconfigured"
    : firestoreStatus === "ok"
      ? "ok"
      : "degraded";

  return {
    checkedAt: now,
    redis: { status: redisStatus, latencyMs: redisLatencyMs },
    webhook: {
      status: webhookStatus,
      signingConfigured,
      lastEventAt,
      lastEventStatus,
    },
    firestore: { status: firestoreStatus },
  };
}
