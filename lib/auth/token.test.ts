import { describe, expect, it } from "vitest";
import {
  AuthVerificationError,
  certCacheTtlMs,
  validateFirebaseClaims,
} from "./token";

const PROJECT = "vexora-test";

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: "uid-123",
    iat: 1_700_000_000,
    exp: 1_700_003_600,
    email: "person@example.com",
    email_verified: true,
    ...overrides,
  };
}

const NOW = 1_700_000_100;

describe("validateFirebaseClaims", () => {
  it("accepts a current token with a verified email", () => {
    expect(validateFirebaseClaims(claims(), PROJECT, NOW)).toEqual({
      uid: "uid-123",
      email: "person@example.com",
      emailVerified: true,
      provider: "firebase",
    });
  });

  it("accepts an audience array that contains the project id", () => {
    expect(
      validateFirebaseClaims(claims({ aud: ["other", PROJECT] }), PROJECT, NOW).uid
    ).toBe("uid-123");
  });

  it("rejects unverified email accounts with 403", () => {
    try {
      validateFirebaseClaims(claims({ email_verified: false }), PROJECT, NOW);
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthVerificationError);
      expect((error as AuthVerificationError).status).toBe(403);
      expect((error as AuthVerificationError).message).toMatch(/verify/i);
    }
  });

  it("rejects a token without an email address", () => {
    expect(() =>
      validateFirebaseClaims(claims({ email: undefined }), PROJECT, NOW)
    ).toThrow(/verified email/i);
  });

  it("rejects the wrong issuer or audience", () => {
    expect(() =>
      validateFirebaseClaims(claims({ iss: "https://example.com" }), PROJECT, NOW)
    ).toThrow(AuthVerificationError);
    expect(() =>
      validateFirebaseClaims(claims({ aud: "someone-else" }), PROJECT, NOW)
    ).toThrow(AuthVerificationError);
  });

  it("rejects expired and not-yet-issued tokens", () => {
    expect(() =>
      validateFirebaseClaims(claims({ exp: NOW - 1 }), PROJECT, NOW)
    ).toThrow(/expired/i);
    expect(() =>
      validateFirebaseClaims(claims({ iat: NOW + 3_600 }), PROJECT, NOW)
    ).toThrow(/expired/i);
  });

  it("rejects missing subjects and malformed payloads", () => {
    expect(() => validateFirebaseClaims(claims({ sub: "" }), PROJECT, NOW)).toThrow(
      AuthVerificationError
    );
    expect(() => validateFirebaseClaims(null, PROJECT, NOW)).toThrow(
      AuthVerificationError
    );
  });
});

describe("certCacheTtlMs", () => {
  it("reads max-age and applies safe bounds", () => {
    expect(certCacheTtlMs("public, max-age=7200")).toBe(7_200_000);
    expect(certCacheTtlMs("max-age=1")).toBe(60_000);
    expect(certCacheTtlMs("max-age=999999")).toBe(86_400_000);
    expect(certCacheTtlMs(null)).toBe(3_600_000);
  });
});
