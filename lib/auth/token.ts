import { X509Certificate, verify as cryptoVerify } from "node:crypto";

/**
 * Server-side identity check for the audit API.
 *
 * The UI mirrors the signed-in user for convenience, but that mirror is fully
 * user-controlled. Every audit request must therefore carry the auth provider's
 * signed token, and this module verifies it before any scan work starts:
 *
 * - Firebase ID tokens: RS256 signature against Google's published certificates,
 *   plus issuer, audience, expiry and `email_verified` claims.
 * - Supabase access tokens (fallback deployments): validated against the
 *   provider's /auth/v1/user endpoint with the project anon key.
 *
 * No service-account secret is needed for the Firebase path, so the deployment
 * stays on public Firebase config only.
 */

export interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: true;
  provider: "firebase" | "supabase";
}

export class AuthVerificationError extends Error {
  readonly status: 401 | 403 | 503;

  constructor(message: string, status: 401 | 403 | 503) {
    super(message);
    this.name = "AuthVerificationError";
    this.status = status;
  }
}

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const CERT_FETCH_TIMEOUT_MS = 5_000;
const SUPABASE_TIMEOUT_MS = 5_000;
const MAX_TOKEN_LENGTH = 20_000;

interface CertCache {
  certs: Map<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;

/** Parse `Cache-Control: public, max-age=123` into a bounded millisecond TTL. */
export function certCacheTtlMs(cacheControl: string | null): number {
  const match = cacheControl?.match(/max-age=(\d+)/i);
  const seconds = match ? Number(match[1]) : 3_600;
  const bounded = Math.min(Math.max(seconds, 60), 86_400);
  return bounded * 1_000;
}

function decodeBase64Url(part: string): Buffer {
  const normalised = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalised + "=".repeat((4 - (normalised.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

function decodeJsonPart(part: string): unknown {
  try {
    return JSON.parse(decodeBase64Url(part).toString("utf8"));
  } catch {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }
}

async function loadFirebaseCerts(): Promise<Map<string, string>> {
  const now = Date.now();
  if (certCache && now < certCache.expiresAt) return certCache.certs;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CERT_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(FIREBASE_CERTS_URL, {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new Error("cert fetch failed");

    const raw = (await response.json()) as Record<string, unknown>;
    const certs = new Map<string, string>();
    for (const [kid, pem] of Object.entries(raw)) {
      if (typeof pem === "string" && pem.includes("BEGIN CERTIFICATE")) {
        certs.set(kid, pem);
      }
    }
    if (certs.size === 0) throw new Error("empty cert set");

    certCache = {
      certs,
      expiresAt: now + certCacheTtlMs(response.headers.get("cache-control")),
    };
    return certs;
  } catch {
    // A short outage should not log every signed-in user out: keep serving the
    // last known certificates for up to a day past their advertised lifetime.
    if (certCache && now < certCache.expiresAt + 86_400_000) return certCache.certs;
    throw new AuthVerificationError(
      "Sign-in verification is temporarily unavailable. Try again in a moment.",
      503
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Validate Firebase ID-token claims. Exported separately so tests can exercise
 * audience, issuer, expiry and verification rules without a live Google key.
 */
export function validateFirebaseClaims(
  payload: unknown,
  projectId: string,
  nowSeconds = Math.floor(Date.now() / 1_000)
): VerifiedUser {
  if (!payload || typeof payload !== "object") {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  const claims = payload as Record<string, unknown>;
  const issuer = `https://securetoken.google.com/${projectId}`;
  const audience = claims.aud;
  const audienceOk =
    audience === projectId ||
    (Array.isArray(audience) && audience.includes(projectId));

  if (claims.iss !== issuer || !audienceOk) {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  const uid = typeof claims.sub === "string" ? claims.sub.trim() : "";
  const exp = typeof claims.exp === "number" ? claims.exp : 0;
  const iat = typeof claims.iat === "number" ? claims.iat : 0;

  if (!uid || !exp || exp <= nowSeconds || iat > nowSeconds + 300) {
    throw new AuthVerificationError("Your session expired. Sign in again.", 401);
  }

  const email = typeof claims.email === "string" ? claims.email.trim() : "";
  if (!email || !email.includes("@")) {
    throw new AuthVerificationError(
      "A verified email address is required to run audits.",
      403
    );
  }
  if (claims.email_verified !== true) {
    throw new AuthVerificationError(
      "Verify your email address before running an audit.",
      403
    );
  }

  return { uid, email, emailVerified: true, provider: "firebase" };
}

async function verifyFirebaseToken(token: string): Promise<VerifiedUser> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    throw new AuthVerificationError("Sign-in isn't configured on this deployment.", 503);
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  const header = decodeJsonPart(parts[0]) as Record<string, unknown> | null;
  if (!header || header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  const certs = await loadFirebaseCerts();
  const pem = certs.get(header.kid);
  if (!pem) {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  let valid = false;
  try {
    const publicKey = new X509Certificate(pem).publicKey;
    valid = cryptoVerify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      publicKey,
      decodeBase64Url(parts[2])
    );
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new AuthVerificationError("Sign in again to run an audit.", 401);
  }

  return validateFirebaseClaims(decodeJsonPart(parts[1]), projectId);
}

async function verifySupabaseToken(token: string): Promise<VerifiedUser> {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!base || !anonKey) {
    throw new AuthVerificationError("Sign-in isn't configured on this deployment.", 503);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/auth/v1/user`, {
      cache: "no-store",
      signal: controller.signal,
      headers: { apikey: anonKey, authorization: `Bearer ${token}` },
    });
    if (response.status === 401 || response.status === 403) {
      throw new AuthVerificationError("Sign in again to run an audit.", 401);
    }
    if (!response.ok) {
      throw new AuthVerificationError(
        "Sign-in verification is temporarily unavailable. Try again in a moment.",
        503
      );
    }

    const user = (await response.json()) as Record<string, unknown>;
    const uid = typeof user.id === "string" ? user.id : "";
    const email = typeof user.email === "string" ? user.email.trim() : "";
    if (!uid || !email.includes("@")) {
      throw new AuthVerificationError(
        "A verified email address is required to run audits.",
        403
      );
    }
    const confirmed = Boolean(user.email_confirmed_at ?? user.confirmed_at);
    if (!confirmed) {
      throw new AuthVerificationError(
        "Verify your email address before running an audit.",
        403
      );
    }

    return { uid, email, emailVerified: true, provider: "supabase" };
  } catch (error) {
    if (error instanceof AuthVerificationError) throw error;
    throw new AuthVerificationError(
      "Sign-in verification is temporarily unavailable. Try again in a moment.",
      503
    );
  } finally {
    clearTimeout(timer);
  }
}

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim() ?? "";
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    throw new AuthVerificationError("Sign in to run an audit.", 401);
  }
  return token;
}

/**
 * Resolve the signed-in, email-verified caller. Throws AuthVerificationError
 * with a safe user-facing message and an HTTP status the route can return.
 */
export async function verifyRequestUser(request: Request): Promise<VerifiedUser> {
  const token = bearerToken(request);

  if (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim()) {
    return verifyFirebaseToken(token);
  }
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) {
    return verifySupabaseToken(token);
  }
  throw new AuthVerificationError("Sign-in isn't configured on this deployment.", 503);
}
