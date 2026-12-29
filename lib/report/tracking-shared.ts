/**
 * Browser-safe Tracking ID format helpers.
 *
 * A tracking ID looks like `vx_<20 hex body><16 hex HMAC signature>`. The
 * signature can only be minted/verified on the server (see `tracking.ts`);
 * this module only carries the shape so share URLs and lookup inputs can be
 * validated without pulling `node:crypto` into client bundles.
 */

export const TRACKING_ID_PREFIX = "vx_";
export const TRACKING_ID_BODY_LENGTH = 20;
export const TRACKING_ID_SIGNATURE_LENGTH = 16;
export const TRACKING_ID_TOTAL_LENGTH =
  TRACKING_ID_PREFIX.length + TRACKING_ID_BODY_LENGTH + TRACKING_ID_SIGNATURE_LENGTH;

const TRACKING_ID_PATTERN = new RegExp(
  `^vx_[0-9a-f]{${TRACKING_ID_BODY_LENGTH}}[0-9a-f]{${TRACKING_ID_SIGNATURE_LENGTH}}$`
);

export function isTrackingIdFormat(value: unknown): value is string {
  return typeof value === "string" && TRACKING_ID_PATTERN.test(value);
}

/** Trim and lowercase a candidate tracking ID, or return null if malformed. */
export function normaliseTrackingIdFormat(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim().toLowerCase();
  return isTrackingIdFormat(candidate) ? candidate : null;
}

/** Compact human display form: first 10 chars plus an ellipsis. */
export function shortTrackingId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 12)}...` : id;
}
