import crypto from "crypto";

const BADGE_SIGNING_SECRET = process.env.BADGE_SIGNING_SECRET || "vexora-badge-secret-change-in-production";

/** Verify a signed badge score token. Returns the score if valid, otherwise 0. */
export function verifyBadgeToken(token: string): { valid: boolean; score: number } {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return { valid: false, score: 0 };

    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString());
    const timestamp = payload.iat * 1000; // iat is in seconds, convert to ms
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    // Check timestamp is not too old
    if (Date.now() - timestamp > maxAge) return { valid: false, score: 0 };

    // Verify HMAC signature
    const message = `${parts[0]}.${parts[1]}`;
    const hmac = crypto.createHmac("sha256", BADGE_SIGNING_SECRET).update(message).digest("base64");

    if (hmac !== parts[2]) return { valid: false, score: 0 };

    return { valid: true, score: payload.score };
  } catch {
    return { valid: false, score: 0 };
  }
}

/** Create a signed badge score token that expires in 24 hours. */
export function createBadgeToken(score: number): string {
  const iat = Math.floor(Date.now() / 1000); // current time in seconds
  const payload = JSON.stringify({ score, iat });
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

/** Clamp a shared score into the 0–10 range used by the badge image. */
export function normaliseBadgeScore(value: string | null): number {
  if (value === null || value.trim() === "") return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(10, Math.round(parsed * 10) / 10));
}

export function badgeColor(score: number): string {
  if (score >= 8) return "#34D399";
  if (score >= 5) return "#F0B429";
  return "#FB7185";
}
