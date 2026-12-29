import crypto from "node:crypto";
import {
  TRACKING_ID_BODY_LENGTH,
  TRACKING_ID_PREFIX,
  isTrackingIdFormat,
  normaliseTrackingIdFormat,
} from "./tracking-shared";

/**
 * Verifiable Tracking IDs for shared scorecards.
 *
 * Format: `vx_<body><sig>` where
 *   body = 20 lowercase hex chars of random entropy (10 bytes)
 *   sig  = first 16 hex chars of HMAC-SHA256(secret, body)
 *
 * The random body makes IDs unguessable and unique; the HMAC suffix makes an
 * ID verifiable offline, so a tampered or invented ID is rejected before the
 * server ever looks in Firestore. Persistence (tracking-store.ts) maps the ID
 * to the sanitised scorecard/delta payload for lookup.
 *
 * Server-only: uses Node's crypto with the tracking secret.
 */

function trackingSecret(): string {
  return (
    process.env.VEXORA_TRACKING_SECRET ||
    process.env.BADGE_SIGNING_SECRET ||
    "vexora-tracking-secret-change-in-production"
  );
}

function signBody(body: string, secret = trackingSecret()): string {
  return crypto.createHmac("sha256", secret).update(body).digest("hex").slice(0, 16);
}

/** Mint a fresh random, signed tracking ID. */
export function createTrackingId(): string {
  const body = crypto.randomBytes(TRACKING_ID_BODY_LENGTH / 2).toString("hex");
  return `${TRACKING_ID_PREFIX}${body}${signBody(body)}`;
}

/** Trim/lowercase and verify the HMAC suffix of a candidate tracking ID. */
export function verifyTrackingId(value: unknown): string | null {
  const candidate = normaliseTrackingIdFormat(value);
  if (!candidate) return null;
  const body = candidate.slice(TRACKING_ID_PREFIX.length, TRACKING_ID_PREFIX.length + TRACKING_ID_BODY_LENGTH);
  const expected = signBody(body);
  const supplied = candidate.slice(-expected.length);
  const expectedBuf = Buffer.from(expected, "utf8");
  const suppliedBuf = Buffer.from(supplied, "utf8");
  if (expectedBuf.length !== suppliedBuf.length) return null;
  return crypto.timingSafeEqual(expectedBuf, suppliedBuf) ? candidate : null;
}

export { isTrackingIdFormat, normaliseTrackingIdFormat };
