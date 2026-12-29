import crypto from "crypto";

const BADGE_SIGNING_SECRET = process.env.BADGE_SIGNING_SECRET || "vexora-badge-secret-change-in-production";

// This module uses Node's crypto and Buffer, so only import it from server
// routes or server-side helpers — never from client components.

export const BADGE_TIERS = ["free", "growth", "pro"] as const;
export type BadgeTier = (typeof BADGE_TIERS)[number];

export const BADGE_STATUSES = ["audited", "unverified"] as const;
export type BadgeStatus = (typeof BADGE_STATUSES)[number];

/** Signed badge/embed payload lifetime. */
export const BADGE_TOKEN_TTL_SECONDS = 24 * 60 * 60;

export interface VerifiedBadge {
  valid: true;
  score: number;
  tier: BadgeTier;
  status: BadgeStatus;
  /** Issued-at, seconds since epoch. */
  iat: number;
  /** Expiry, seconds since epoch. */
  exp: number;
}

export interface InvalidBadge {
  valid: false;
  score: 0;
}

export type BadgeVerification = VerifiedBadge | InvalidBadge;

const INVALID: InvalidBadge = { valid: false, score: 0 };

function isBadgeTier(value: unknown): value is BadgeTier {
  return typeof value === "string" && (BADGE_TIERS as readonly string[]).includes(value);
}

function isBadgeStatus(value: unknown): value is BadgeStatus {
  return typeof value === "string" && (BADGE_STATUSES as readonly string[]).includes(value);
}

function normaliseScore(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(10, Math.round(value * 10) / 10));
}

/**
 * Verify a signed badge/embed token. Returns the signed score, tier, status
 * and timestamp window when valid, otherwise `{ valid: false, score: 0 }`.
 */
export function verifyBadgeToken(token: string, now = Date.now()): BadgeVerification {
  try {
    if (typeof token !== "string" || token.length > 2_048) return INVALID;
    const parts = token.split(".");
    if (parts.length !== 3) return INVALID;
    const [encodedHeader, encodedPayload, signature] = parts;
    if (!encodedHeader || !encodedPayload || !signature) return INVALID;

    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as {
      alg?: unknown;
      typ?: unknown;
    };
    if (header?.alg !== "HS256") return INVALID;

    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      score?: unknown;
      tier?: unknown;
      status?: unknown;
      iat?: unknown;
      exp?: unknown;
    };

    if (typeof payload.score !== "number" || !Number.isFinite(payload.score)) return INVALID;
    if (payload.score < 0 || payload.score > 10) return INVALID;
    if (!isBadgeTier(payload.tier)) return INVALID;
    if (!isBadgeStatus(payload.status)) return INVALID;
    if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat)) return INVALID;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return INVALID;

    const nowSeconds = Math.floor(now / 1000);
    // Expiry is mandatory; a tiny 60s clock-skew allowance applies only to iat.
    if (payload.exp <= nowSeconds) return INVALID;
    if (payload.iat > nowSeconds + 60) return INVALID;
    if (payload.exp <= payload.iat) return INVALID;
    if (payload.exp - payload.iat > BADGE_TOKEN_TTL_SECONDS * 2) return INVALID;

    const expected = crypto
      .createHmac("sha256", BADGE_SIGNING_SECRET)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest("base64url");
    const suppliedBuf = Buffer.from(signature, "utf8");
    const expectedBuf = Buffer.from(expected, "utf8");
    if (suppliedBuf.length !== expectedBuf.length) return INVALID;
    if (!crypto.timingSafeEqual(suppliedBuf, expectedBuf)) return INVALID;

    return {
      valid: true,
      score: normaliseScore(payload.score),
      tier: payload.tier,
      status: payload.status,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return INVALID;
  }
}

export interface CreateBadgeTokenOptions {
  /** Account plan at mint time (server-resolved; defaults to free). */
  tier?: BadgeTier;
  /** Attestation status of the score (defaults to audited). */
  status?: BadgeStatus;
  /** Injectable clock in milliseconds for tests. */
  now?: number;
  ttlSeconds?: number;
}

/**
 * Create a signed badge/embed token carrying the score, account tier,
 * attestation status and issue/expiry timestamps.
 */
export function createBadgeToken(score: number, options: CreateBadgeTokenOptions = {}): string {
  const now = options.now ?? Date.now();
  const iat = Math.floor(now / 1000);
  const ttl = Math.max(60, Math.min(BADGE_TOKEN_TTL_SECONDS, Math.trunc(options.ttlSeconds ?? BADGE_TOKEN_TTL_SECONDS)));
  const exp = iat + ttl;
  const tier = isBadgeTier(options.tier) ? options.tier : "free";
  const status = isBadgeStatus(options.status) ? options.status : "audited";

  const payload = JSON.stringify({
    score: normaliseScore(score),
    tier,
    status,
    iat,
    exp,
  });
  const header = JSON.stringify({ alg: "HS256", typ: "JWT" });
  const encodedHeader = Buffer.from(header).toString("base64url");
  const encodedPayload = Buffer.from(payload).toString("base64url");

  const message = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac("sha256", BADGE_SIGNING_SECRET)
    .update(message)
    .digest("base64url");

  return `${message}.${signature}`;
}
