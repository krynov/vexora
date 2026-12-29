import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createBadgeToken, verifyBadgeToken } from "./badge-token";

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const NOW_SECONDS = Math.floor(NOW / 1000);

describe("signed badge tokens", () => {
  it("round-trips score, tier, status and timestamps", () => {
    const token = createBadgeToken(8.7, {
      tier: "growth",
      status: "audited",
      now: NOW,
    });
    expect(token.split(".")).toHaveLength(3);
    expect(verifyBadgeToken(token, NOW)).toEqual({
      valid: true,
      score: 8.7,
      tier: "growth",
      status: "audited",
      iat: NOW_SECONDS,
      exp: NOW_SECONDS + 24 * 60 * 60,
    });
  });

  it("defaults to the free tier and clamps scores", () => {
    const token = createBadgeToken(42, { now: NOW });
    expect(verifyBadgeToken(token, NOW)).toMatchObject({
      valid: true,
      score: 10,
      tier: "free",
      status: "audited",
    });
  });

  it("rejects expired tokens and future-dated tokens", () => {
    const token = createBadgeToken(7.4, { now: NOW });
    const afterExpiry = NOW + (24 * 60 * 60 + 1) * 1000;
    expect(verifyBadgeToken(token, afterExpiry)).toEqual({ valid: false, score: 0 });

    const future = createBadgeToken(7.4, { now: NOW + 10 * 60 * 1000 });
    expect(verifyBadgeToken(future, NOW)).toEqual({ valid: false, score: 0 });
  });

  it("rejects tampered, malformed and wrong-shape tokens", () => {
    const token = createBadgeToken(9.1, { tier: "pro", now: NOW });
    const [header, payload, signature] = token.split(".");
    expect(verifyBadgeToken("", NOW)).toEqual({ valid: false, score: 0 });
    expect(verifyBadgeToken("not-a-token", NOW)).toEqual({ valid: false, score: 0 });
    expect(verifyBadgeToken(`${header}.${payload}.tampered`, NOW)).toEqual({
      valid: false,
      score: 0,
    });

    const forgedPayload = Buffer.from(
      JSON.stringify({
        score: 10,
        tier: "pro",
        status: "audited",
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 86_400,
      })
    ).toString("base64url");
    expect(verifyBadgeToken(`${header}.${forgedPayload}.${signature}`, NOW)).toEqual({
      valid: false,
      score: 0,
    });

    // A correctly signed payload missing the required tier/status/expiry shape
    // is also rejected.
    const legacyPayload = Buffer.from(
      JSON.stringify({ score: 9.1, iat: NOW_SECONDS })
    ).toString("base64url");
    const legacySig = createHmac(
      "sha256",
      process.env.BADGE_SIGNING_SECRET || "vexora-badge-secret-change-in-production"
    )
      .update(`${header}.${legacyPayload}`)
      .digest("base64url");
    expect(verifyBadgeToken(`${header}.${legacyPayload}.${legacySig}`, NOW)).toEqual({
      valid: false,
      score: 0,
    });
  });

  it("rejects tokens with an oversized lifetime", () => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        score: 8,
        tier: "free",
        status: "audited",
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 60 * 60 * 24 * 30,
      })
    ).toString("base64url");
    const sig = createHmac(
      "sha256",
      process.env.BADGE_SIGNING_SECRET || "vexora-badge-secret-change-in-production"
    )
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(verifyBadgeToken(`${header}.${payload}.${sig}`, NOW)).toEqual({
      valid: false,
      score: 0,
    });
  });
});
