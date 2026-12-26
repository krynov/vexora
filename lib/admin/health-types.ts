/**
 * Client-safe shapes and parser for the admin health/telemetry strip.
 *
 * Server checks live in `lib/admin/health.ts` (which imports Redis and
 * Firestore); this module keeps the browser bundle free of those imports.
 */

export type HealthStatus = "ok" | "degraded" | "unconfigured";

export interface OpsHealth {
  checkedAt: number;
  redis: {
    status: HealthStatus;
    /** PING round-trip in ms when status is `ok`, otherwise null. */
    latencyMs: number | null;
  };
  webhook: {
    status: HealthStatus;
    signingConfigured: boolean;
    /** Most recent stored webhook event, when any. */
    lastEventAt: number | null;
    lastEventStatus: string | null;
  };
  firestore: {
    status: HealthStatus;
  };
}

const HEALTH_STATUSES: readonly string[] = ["ok", "degraded", "unconfigured"];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function status(value: unknown): HealthStatus | null {
  return typeof value === "string" && HEALTH_STATUSES.includes(value)
    ? (value as HealthStatus)
    : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Validate `{ ok, health }` (or a flat health object) from `/api/admin/health`. */
export function parseOpsHealthResponse(value: unknown): OpsHealth | null {
  const envelope = asRecord(value);
  if (!envelope) return null;
  const raw = asRecord(envelope.health) ?? envelope;

  const checkedAt = finiteNumber(raw.checkedAt);
  const redisRaw = asRecord(raw.redis);
  const webhookRaw = asRecord(raw.webhook);
  const firestoreRaw = asRecord(raw.firestore);
  if (!redisRaw || !webhookRaw || !firestoreRaw || checkedAt === null) return null;

  const redisStatus = status(redisRaw.status);
  const webhookStatus = status(webhookRaw.status);
  const firestoreStatus = status(firestoreRaw.status);
  if (!redisStatus || !webhookStatus || !firestoreStatus) return null;

  const lastEventStatus =
    typeof webhookRaw.lastEventStatus === "string" && webhookRaw.lastEventStatus.trim()
      ? webhookRaw.lastEventStatus.trim().slice(0, 40)
      : null;

  return {
    checkedAt,
    redis: {
      status: redisStatus,
      latencyMs: finiteNumber(redisRaw.latencyMs),
    },
    webhook: {
      status: webhookStatus,
      signingConfigured: webhookRaw.signingConfigured === true,
      lastEventAt: finiteNumber(webhookRaw.lastEventAt),
      lastEventStatus,
    },
    firestore: {
      status: firestoreStatus,
    },
  };
}
