import { afterEach, describe, expect, it } from "vitest";
import { createTrackingId, verifyTrackingId } from "./tracking";
import {
  TRACKING_ID_BODY_LENGTH,
  TRACKING_ID_PREFIX,
  TRACKING_ID_SIGNATURE_LENGTH,
  TRACKING_ID_TOTAL_LENGTH,
  isTrackingIdFormat,
  normaliseTrackingIdFormat,
  shortTrackingId,
} from "./tracking-shared";

const originalSecret = process.env.VEXORA_TRACKING_SECRET;
const originalBadgeSecret = process.env.BADGE_SIGNING_SECRET;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.VEXORA_TRACKING_SECRET;
  else process.env.VEXORA_TRACKING_SECRET = originalSecret;
  if (originalBadgeSecret === undefined) delete process.env.BADGE_SIGNING_SECRET;
  else process.env.BADGE_SIGNING_SECRET = originalBadgeSecret;
});

describe("tracking IDs", () => {
  it("mints verifiable vx_ IDs with a random body and HMAC suffix", () => {
    const first = createTrackingId();
    const second = createTrackingId();

    expect(first).toMatch(/^vx_[0-9a-f]{36}$/);
    expect(first).toHaveLength(TRACKING_ID_TOTAL_LENGTH);
    expect(first).toBe(first.toLowerCase());
    expect(first.startsWith(TRACKING_ID_PREFIX)).toBe(true);
    expect(first.slice(3, 3 + TRACKING_ID_BODY_LENGTH)).toMatch(/^[0-9a-f]{20}$/);
    expect(first.slice(-TRACKING_ID_SIGNATURE_LENGTH)).toMatch(/^[0-9a-f]{16}$/);
    expect(second).not.toBe(first);
    expect(verifyTrackingId(first)).toBe(first);
    expect(verifyTrackingId(second)).toBe(second);
  });

  it("normalises case and surrounding whitespace when verifying", () => {
    const id = createTrackingId();
    expect(verifyTrackingId(`  ${id.toUpperCase()}  `)).toBe(id);
    expect(normaliseTrackingIdFormat(` ${id.toUpperCase()} `)).toBe(id);
  });

  it("rejects malformed, tampered and invented IDs", () => {
    const id = createTrackingId();
    const body = id.slice(3, 23);
    const signature = id.slice(23);

    expect(verifyTrackingId("")).toBeNull();
    expect(verifyTrackingId(null)).toBeNull();
    expect(verifyTrackingId(42)).toBeNull();
    expect(verifyTrackingId(`vx_${body}`)).toBeNull();
    expect(verifyTrackingId(`${id}0`)).toBeNull();
    expect(verifyTrackingId(`xy_${body}${signature}`)).toBeNull();
    expect(verifyTrackingId(`vx_${"g".repeat(36)}`)).toBeNull();

    // Flip a single hex char in the random body (signature no longer matches).
    const flippedBody = (body[0] === "0" ? "1" : "0") + body.slice(1);
    expect(verifyTrackingId(`vx_${flippedBody}${signature}`)).toBeNull();

    // Flip a single hex char in the signature.
    const flippedSig = (signature[0] === "0" ? "1" : "0") + signature.slice(1);
    expect(verifyTrackingId(`vx_${body}${flippedSig}`)).toBeNull();
  });

  it("uses VEXORA_TRACKING_SECRET (then BADGE_SIGNING_SECRET) for the HMAC", () => {
    process.env.VEXORA_TRACKING_SECRET = "tracking-secret-one";
    const first = createTrackingId();
    expect(verifyTrackingId(first)).toBe(first);

    // A different secret invalidates the old signature.
    process.env.VEXORA_TRACKING_SECRET = "tracking-secret-two";
    expect(verifyTrackingId(first)).toBeNull();

    // Unsetting the tracking secret falls back to badge signing secret.
    delete process.env.VEXORA_TRACKING_SECRET;
    process.env.BADGE_SIGNING_SECRET = "badge-secret-test";
    const viaBadge = createTrackingId();
    expect(verifyTrackingId(viaBadge)).toBe(viaBadge);
  });

  it("validates format and produces a compact display form", () => {
    const id = createTrackingId();
    expect(isTrackingIdFormat(id)).toBe(true);
    expect(isTrackingIdFormat(id.toUpperCase())).toBe(false);
    expect(isTrackingIdFormat(`${id} `)).toBe(false);
    expect(isTrackingIdFormat("vx_123")).toBe(false);
    expect(shortTrackingId(id)).toBe(`${id.slice(0, 12)}...`);
    expect(shortTrackingId("vx_short")).toBe("vx_short");
  });
});
