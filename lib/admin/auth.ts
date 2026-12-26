import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Server-only admin authentication.
 *
 * Two credentials are accepted by admin APIs and pages:
 *   - `ADMIN_API_KEY` sent as `Authorization: Bearer <key>` or `x-admin-key`
 *   - a short-lived, HMAC-signed HttpOnly session cookie minted when the
 *     operator unlocks the panel with `ADMIN_API_KEY`.
 *
 * The cookie never contains the key. Its signature is derived from the
 * configured key, so rotating `ADMIN_API_KEY` immediately invalidates every
 * existing admin session. Never import this module from a client component.
 */

export const ADMIN_SESSION_COOKIE = "vexora_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;
const ADMIN_SESSION_TTL_MS = ADMIN_SESSION_TTL_SECONDS * 1_000;
const ADMIN_SESSION_VERSION = "v1";
const ADMIN_SESSION_CONTEXT = "vexora-admin-session";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function safeEqual(left: string, right: string): boolean {
  return timingSafeEqual(digest(left), digest(right));
}

export function readAdminApiKey(
  env: Record<string, string | undefined> = process.env
): string {
  return env.ADMIN_API_KEY?.trim() ?? "";
}

/** Constant-time check of a raw admin key (used for headers and unlock). */
export function verifyAdminKey(value: string | null | undefined, adminKey: string): boolean {
  const configured = adminKey.trim();
  const provided = typeof value === "string" ? value.trim() : "";
  if (!configured || !provided) return false;
  return safeEqual(configured, provided);
}

/**
 * Constant-time check of `Authorization: Bearer <ADMIN_API_KEY>`. Hashing both
 * sides first keeps the comparison length-independent.
 */
export function verifyAdminBearer(header: string | null, adminKey: string): boolean {
  if (!header) return false;

  const match = /^Bearer\s+(\S.*)$/i.exec(header.trim());
  if (!match) return false;
  return verifyAdminKey(match[1], adminKey);
}

function signSessionPayload(payload: string, adminKey: string): string {
  return createHmac("sha256", adminKey.trim())
    .update(`${ADMIN_SESSION_CONTEXT}:${payload}`)
    .digest("base64url");
}

export interface AdminSession {
  token: string;
  /** Epoch milliseconds when the session stops being accepted. */
  expiresAt: number;
}

export interface AdminSessionOptions {
  /** Injectable clock for tests; defaults to `Date.now()`. */
  now?: number;
  /** Injectable nonce for deterministic tests. */
  nonce?: string;
}

/** Mint a signed admin session token. Requires a configured admin key. */
export function createAdminSession(
  adminKey: string,
  options: AdminSessionOptions = {}
): AdminSession {
  const key = adminKey.trim();
  if (!key) {
    throw new Error("ADMIN_API_KEY is required to create an admin session.");
  }

  const now = options.now ?? Date.now();
  const expiresAt = Math.floor(now + ADMIN_SESSION_TTL_MS);
  const nonce = options.nonce ?? randomBytes(18).toString("base64url");
  const payload = `${ADMIN_SESSION_VERSION}.${expiresAt}.${nonce}`;
  const signature = signSessionPayload(payload, key);

  return { token: `${payload}.${signature}`, expiresAt };
}

export function createAdminSessionToken(
  adminKey: string,
  options: AdminSessionOptions = {}
): string {
  return createAdminSession(adminKey, options).token;
}

export interface AdminSessionVerification {
  valid: boolean;
  expiresAt?: number;
}

/** Verify signature and expiry of an admin session cookie value. */
export function verifyAdminSessionToken(
  token: string | null | undefined,
  adminKey: string,
  now = Date.now()
): AdminSessionVerification {
  const key = adminKey.trim();
  const raw = typeof token === "string" ? token.trim() : "";
  if (!key || !raw || raw.length > 512) return { valid: false };

  const parts = raw.split(".");
  if (parts.length !== 4) return { valid: false };

  const [version, rawExpiresAt, nonce, signature] = parts;
  if (version !== ADMIN_SESSION_VERSION) return { valid: false };
  if (!/^\d{1,16}$/.test(rawExpiresAt)) return { valid: false };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce)) return { valid: false };

  const expiresAt = Number(rawExpiresAt);
  // Reject expired tokens and tokens claiming an impossible lifetime.
  if (
    !Number.isFinite(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + ADMIN_SESSION_TTL_MS + 60_000
  ) {
    return { valid: false };
  }

  const expected = signSessionPayload(`${version}.${rawExpiresAt}.${nonce}`, key);
  if (!safeEqual(expected, signature)) return { valid: false };

  return { valid: true, expiresAt };
}

/** Read one cookie value from a raw `Cookie` header. */
export function readCookieValue(header: string | null, name: string): string | null {
  if (!header) return null;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;

    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export interface AdminCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

/**
 * Cookie attributes for the admin session. `Secure` is always on in
 * production; tests may override it explicitly.
 */
export function adminSessionCookieOptions(
  options: { secure?: boolean; maxAge?: number } = {}
): AdminCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: options.secure ?? process.env.NODE_ENV === "production",
    path: "/",
    maxAge: options.maxAge ?? ADMIN_SESSION_TTL_SECONDS,
  };
}

export type AdminAuthMethod = "bearer" | "x-admin-key" | "session";

export type AdminAuthResult =
  | { ok: true; method: AdminAuthMethod; expiresAt?: number }
  | {
      ok: false;
      status: 401 | 503;
      code: "unauthorized" | "admin_not_configured";
      error: string;
    };

export interface VerifyAdminRequestOptions {
  env?: Record<string, string | undefined>;
  now?: number;
}

/**
 * Authorise an admin API request with either a valid key header or a valid
 * signed session cookie. Missing server configuration is a 503; any absent,
 * wrong or expired credential is a 401.
 */
export function verifyAdminRequest(
  request: Request,
  options: VerifyAdminRequestOptions = {}
): AdminAuthResult {
  const adminKey = readAdminApiKey(options.env);
  if (!adminKey) {
    return {
      ok: false,
      status: 503,
      code: "admin_not_configured",
      error: "Admin access is not configured (ADMIN_API_KEY missing).",
    };
  }

  const authorization = request.headers.get("authorization");
  if (authorization && verifyAdminBearer(authorization, adminKey)) {
    return { ok: true, method: "bearer" };
  }

  const headerKey = request.headers.get("x-admin-key");
  if (headerKey && verifyAdminKey(headerKey, adminKey)) {
    return { ok: true, method: "x-admin-key" };
  }

  const cookie = readCookieValue(
    request.headers.get("cookie"),
    ADMIN_SESSION_COOKIE
  );
  const session = verifyAdminSessionToken(cookie, adminKey, options.now);
  if (session.valid) {
    return { ok: true, method: "session", expiresAt: session.expiresAt };
  }

  return { ok: false, status: 401, code: "unauthorized", error: "Unauthorized." };
}
