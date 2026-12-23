// Server-side Cloudflare Turnstile check shared by the audit, battle and
// contact endpoints.
//
// The feature is inert until TURNSTILE_SECRET_KEY is set: local development,
// tests and preview deployments keep working without Cloudflare credentials.
// When it is set, every protected action must arrive with a token the browser
// obtained from Turnstile, and we confirm that token with Cloudflare before
// spending any server time, account quota or email delivery.

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** How long to wait for Cloudflare before treating the check as unavailable. */
const VERIFY_TIMEOUT_MS = 5_000;

export type TurnstileFailure = "missing_token" | "rejected" | "unavailable";

export type TurnstileResult =
  | { ok: true; skipped: boolean }
  | { ok: false; reason: TurnstileFailure };

export interface CaptchaErrorBody {
  error: string;
  code: "captcha_required" | "captcha_failed" | "captcha_unavailable";
}

export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

/** Client IP as forwarded by the platform proxy (Vercel, Cloudflare, etc.). */
export function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || null;
}

/**
 * A rejected or missing token is the caller's problem (400). An unreachable
 * Cloudflare is ours, so the browser may retry (503).
 */
export function captchaErrorStatus(reason: TurnstileFailure): number {
  return reason === "unavailable" ? 503 : 400;
}

export function captchaErrorBody(reason: TurnstileFailure): CaptchaErrorBody {
  switch (reason) {
    case "missing_token":
      return {
        error: "Complete the browser verification before running a scan.",
        code: "captcha_required",
      };
    case "rejected":
      return {
        error: "Browser verification expired. Complete the check again to continue.",
        code: "captcha_failed",
      };
    case "unavailable":
      return {
        error: "Browser verification is temporarily unavailable. Try again in a moment.",
        code: "captcha_unavailable",
      };
  }
}

/**
 * Verify a Turnstile response token. Tokens are single-use and short-lived, so
 * callers must request a fresh one for every attempt.
 */
export async function verifyTurnstileToken(
  token: unknown,
  remoteIp?: string | null,
  expectedAction?: string
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return { ok: true, skipped: true };

  if (typeof token !== "string" || token.trim().length === 0) {
    return { ok: false, reason: "missing_token" };
  }

  const form = new URLSearchParams({ secret, response: token });
  const ip = remoteIp?.split(",")[0]?.trim();
  if (ip) form.set("remoteip", ip);

  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };

    const data = (await response.json()) as {
      success?: boolean;
      action?: string;
    };
    if (data.success !== true) return { ok: false, reason: "rejected" };
    // When an action is supplied, Cloudflare echoes it back. A mismatch means
    // the token was minted for a different form on the same site.
    if (expectedAction && data.action !== expectedAction) {
      return { ok: false, reason: "rejected" };
    }
    return { ok: true, skipped: false };
  } catch {
    // Network failure or timeout: fail closed rather than letting unverified
    // traffic through, but let the caller return a retryable 503.
    return { ok: false, reason: "unavailable" };
  }
}
