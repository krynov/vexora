import { describe, expect, it } from "vitest";
import { createBadgeToken, verifyBadgeToken } from "./badge-token";

describe("signed badge tokens", () => {
  it("round-trips a score that the badge route can trust", () => {
    const token = createBadgeToken(8.7);
    expect(token.split(".")).toHaveLength(3);
    expect(verifyBadgeToken(token)).toEqual({ valid: true, score: 8.7 });
  });

  it("rejects tampered, malformed and wrong-shape tokens", () => {
    const token = createBadgeToken(9.1);
    const [header, payload, signature] = token.split(".");
    expect(verifyBadgeToken("")).toEqual({ valid: false, score: 0 });
    expect(verifyBadgeToken("not-a-token")).toEqual({ valid: false, score: 0 });
    expect(verifyBadgeToken(`${header}.${payload}.tampered`)).toEqual({
      valid: false,
      score: 0,
    });
    const forgedPayload = Buffer.from(JSON.stringify({ score: 10, iat: Math.floor(Date.now() / 1000) })).toString(
      "base64url"
    );
    expect(verifyBadgeToken(`${header}.${forgedPayload}.${signature}`)).toEqual({
      valid: false,
      score: 0,
    });
  });
});
