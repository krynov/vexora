import { createHash, timingSafeEqual, randomBytes } from "node:crypto";

/**
 * Pure helpers for Vexora API keys (no Firebase imports, so they are cheap to
 * unit-test and safe to import in non-server contexts).
 *
 * Key format: `vx_live_<keyId>_<secret>`, where keyId is 16 hex chars and the
 * secret is 48 hex chars. Hex keeps the separators unambiguous.
 */

const KEY_PREFIX = "vx_live";
const KEY_ID_BYTES = 8;
const SECRET_BYTES = 24;

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function generateApiKeyMaterial(): {
  keyId: string;
  secret: string;
  key: string;
  prefix: string;
} {
  const keyId = randomBytes(KEY_ID_BYTES).toString("hex");
  const secret = randomBytes(SECRET_BYTES).toString("hex");
  return {
    keyId,
    secret,
    key: `${KEY_PREFIX}_${keyId}_${secret}`,
    prefix: secret.slice(0, 6),
  };
}

export function parseApiKey(raw: string): { keyId: string; secret: string } | null {
  const value = raw.trim();
  const parts = value.split("_");
  if (parts.length !== 4) return null;
  const [prefix, mode, keyId, secret] = parts;
  if (prefix !== "vx" || mode !== "live") return null;
  if (!/^[0-9a-f]{16}$/i.test(keyId)) return null;
  if (!/^[0-9a-f]{48}$/i.test(secret)) return null;
  return { keyId: keyId.toLowerCase(), secret: secret.toLowerCase() };
}

export function secretMatches(secret: string, storedHash: string): boolean {
  const provided = Buffer.from(hashSecret(secret), "hex");
  const stored = Buffer.from(storedHash, "hex");
  if (provided.length !== stored.length) return false;
  return timingSafeEqual(provided, stored);
}
