import { describe, expect, it } from "vitest";
import {
  generateApiKeyMaterial,
  hashSecret,
  parseApiKey,
  secretMatches,
} from "./crypto";

describe("api key crypto", () => {
  it("generates a key in the documented shape", () => {
    const { key, keyId, secret, prefix } = generateApiKeyMaterial();
    expect(key).toBe(`vx_live_${keyId}_${secret}`);
    expect(keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(secret).toMatch(/^[0-9a-f]{48}$/);
    expect(prefix).toBe(secret.slice(0, 6));
  });

  it("round-trips through parseApiKey", () => {
    const { key, keyId, secret } = generateApiKeyMaterial();
    expect(parseApiKey(key)).toEqual({ keyId, secret });
  });

  it("rejects malformed keys", () => {
    expect(parseApiKey("")).toBeNull();
    expect(parseApiKey("vx_live_short_secret")).toBeNull();
    expect(parseApiKey("pk_live_0123456789abcdef_" + "a".repeat(48))).toBeNull();
    expect(parseApiKey("vx_live_zzzz_1234")).toBeNull();
  });

  it("hashes deterministically without exposing the secret", () => {
    const { secret } = generateApiKeyMaterial();
    const hash = hashSecret(secret);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashSecret(secret));
    expect(hash).not.toContain(secret);
  });

  it("matches only the correct secret", () => {
    const first = generateApiKeyMaterial();
    const second = generateApiKeyMaterial();
    const hash = hashSecret(first.secret);
    expect(secretMatches(first.secret, hash)).toBe(true);
    expect(secretMatches(second.secret, hash)).toBe(false);
    expect(secretMatches(first.secret, "not-hex")).toBe(false);
  });
});
