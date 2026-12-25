import { NextResponse } from "next/server";
import { clientKeyFromHeaders } from "@/lib/audit/guard";
import { isAdminAvailable, verifyApiKey, type VerifiedApiKey } from "@/lib/api-keys/keys";
import {
  apiRateLimitHeaders,
  consumeApiIpRateLimit,
  consumeApiRateLimit,
  peekApiIpRateLimit,
  type ApiRateLimit,
} from "@/lib/api-keys/rate-limit";
import { normalizePlanId, type PlanId } from "@/lib/plans/config";
import { readUserPlan } from "@/lib/plans/user-plan";

/**
 * Shared HTTP helpers for the developer API (`/api/v1/*`).
 *
 * Every endpoint is rate limited:
 * - Key-authenticated endpoints use the verified API key's bucket, sized by
 *   the owner's effective plan (free 10/min, growth 30/min, pro 60/min).
 * - Requests without a valid key are limited by IP (30/min) so key guessing
 *   and unauthenticated traffic are throttled. An exhausted IP bucket also
 *   short-circuits key lookups from that IP.
 * - Session-authenticated key management endpoints are limited by IP too.
 *
 * Every response carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and
 * `X-RateLimit-Reset`; blocked requests are `429` with `Retry-After` and a
 * structured body including `retryAfter` and `resetAt`.
 */

export function apiJson(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

/** 429 response for whichever bucket blocked the request. */
export function apiRateLimited(
  rate: ApiRateLimit,
  options: {
    code?: string;
    message?: string;
    headers?: Record<string, string>;
  } = {}
): NextResponse {
  const wait = Math.max(1, Math.ceil(rate.retryAfter));
  return apiJson(
    {
      error: options.message ?? `Rate limit reached. Try again in ${wait}s.`,
      code: options.code ?? "rate_limited",
      limit: rate.limit,
      remaining: rate.remaining,
      retryAfter: wait,
      resetAt: new Date(rate.reset * 1_000).toISOString(),
      resetAtUnix: rate.reset,
    },
    429,
    { ...apiRateLimitHeaders(rate), ...options.headers }
  );
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || null;
}

export type IpRateGate =
  | { ok: true; rate: ApiRateLimit; headers: Record<string, string> }
  | { ok: false; response: NextResponse };

/**
 * Per-IP limiter used as the fallback for unauthenticated API calls and as
 * the primary limit for the session-authenticated key management routes.
 */
export async function enforceApiIpRateLimit(request: Request): Promise<IpRateGate> {
  const ip = clientKeyFromHeaders(request.headers);
  const rate = await consumeApiIpRateLimit(ip);
  if (!rate.allowed) {
    return { ok: false, response: apiRateLimited(rate) };
  }
  return { ok: true, rate, headers: apiRateLimitHeaders(rate) };
}

function blockedIpResponse(rate: ApiRateLimit): NextResponse | null {
  return rate.allowed ? null : apiRateLimited(rate);
}

async function ipAuthFailure(
  request: Request,
  body: { error: string; code: string }
): Promise<NextResponse> {
  const gate = await enforceApiIpRateLimit(request);
  if (!gate.ok) return gate.response;
  return apiJson(body, 401, gate.headers);
}

export type DeveloperApiAuth =
  | {
      ok: true;
      key: VerifiedApiKey;
      plan: PlanId;
      rate: ApiRateLimit;
      headers: Record<string, string>;
    }
  | { ok: false; response: NextResponse };

/**
 * Authenticate an API-key request and consume one token from its per-key
 * burst bucket. Missing or invalid keys are counted against the caller's IP
 * bucket so failed attempts are throttled too.
 */
export async function authenticateDeveloperApi(
  request: Request
): Promise<DeveloperApiAuth> {
  if (!isAdminAvailable()) {
    return {
      ok: false,
      response: apiJson(
        {
          error: "The Vexora API is not enabled on this deployment yet.",
          code: "api_disabled",
        },
        503
      ),
    };
  }

  const raw = bearerToken(request);
  if (!raw) {
    return {
      ok: false,
      response: await ipAuthFailure(request, {
        error: "Missing API key. Send it as `Authorization: Bearer vx_live_...`.",
        code: "missing_api_key",
      }),
    };
  }

  // If this IP has already burned through its fallback budget, stop before
  // looking the key up (no Firestore read for blocked callers). A valid key or
  // a still-allowed failed attempt is counted when it is actually resolved.
  const ipPeek = await peekApiIpRateLimit(clientKeyFromHeaders(request.headers));
  const blocked = blockedIpResponse(ipPeek);
  if (blocked) {
    return { ok: false, response: blocked };
  }

  let key: VerifiedApiKey | null = null;
  try {
    key = await verifyApiKey(raw);
  } catch {
    return {
      ok: false,
      response: apiJson(
        {
          error: "The API is temporarily unavailable. Try again shortly.",
          code: "api_unavailable",
        },
        503
      ),
    };
  }

  if (!key) {
    return {
      ok: false,
      response: await ipAuthFailure(request, {
        error: "That API key is invalid or revoked.",
        code: "invalid_api_key",
      }),
    };
  }

  let plan: PlanId = "free";
  try {
    plan = normalizePlanId((await readUserPlan(key.uid)).effectivePlan);
  } catch {
    plan = "free";
  }

  const rate = await consumeApiRateLimit(key.keyId, plan);
  if (!rate.allowed) {
    return { ok: false, response: apiRateLimited(rate) };
  }

  return { ok: true, key, plan, rate, headers: apiRateLimitHeaders(rate) };
}
