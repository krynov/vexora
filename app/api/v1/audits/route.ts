import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { assertPublicHttpUrl, BlockedUrlError } from "@/lib/audit/guard";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import { listAuditSummaries, recordAudit } from "@/lib/audit/history-store";
import { isAdminAvailable, verifyApiKey, type VerifiedApiKey } from "@/lib/api-keys/keys";
import { consumeApiDailyQuota, consumeApiRateLimit, type ApiRateLimit } from "@/lib/api-keys/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_URL_LENGTH = 2048;
const MAX_BODY_BYTES = 4_096;

function json(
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

function rateHeaders(rate: ApiRateLimit): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
  };
  if (!rate.allowed) headers["Retry-After"] = String(rate.retryAfter);
  return headers;
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || null;
}

async function authenticate(
  request: Request
): Promise<{ key: VerifiedApiKey } | { error: NextResponse }> {
  if (!isAdminAvailable()) {
    return {
      error: json(
        {
          error: "The Vexora API is not enabled on this deployment yet.",
          code: "api_disabled",
        },
        503
      ),
    };
  }

  const raw = bearer(request);
  if (!raw) {
    return {
      error: json(
        {
          error: "Missing API key. Send it as `Authorization: Bearer vx_live_...`.",
          code: "missing_api_key",
        },
        401
      ),
    };
  }

  const key = await verifyApiKeySafely(raw);
  if (!key) {
    return {
      error: json(
        { error: "That API key is invalid or revoked.", code: "invalid_api_key" },
        401
      ),
    };
  }

  return { key };
}

async function verifyApiKeySafely(raw: string): Promise<VerifiedApiKey | null> {
  try {
    return await verifyApiKey(raw);
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = await authenticate(request);
  if ("error" in auth) return auth.error;

  const rate = await consumeApiRateLimit(auth.key.keyId);
  if (!rate.allowed) {
    return json(
      {
        error: `Rate limit reached. Try again in ${rate.retryAfter}s.`,
        code: "rate_limited",
      },
      429,
      rateHeaders(rate)
    );
  }

  // A scan costs real work, so it also counts against a daily cap.
  const daily = await consumeApiDailyQuota(auth.key.keyId);
  if (!daily.allowed) {
    return json(
      {
        error: `Daily limit reached (${daily.limit} audits per key). Try again in ${daily.retryAfter}s.`,
        code: "daily_limit",
      },
      429,
      { ...rateHeaders(rate), "Retry-After": String(daily.retryAfter) }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return json({ error: error.message }, 413);
    if (error instanceof UnsupportedMediaTypeError) return json({ error: error.message }, 415);
    return json({ error: "Invalid request body." }, 400);
  }

  const url = (body as { url?: unknown } | null)?.url;
  if (!url || typeof url !== "string") {
    return json({ error: "A `url` field is required.", code: "invalid_url" }, 400);
  }
  if (url.length > MAX_URL_LENGTH) {
    return json({ error: "That URL is too long to audit.", code: "invalid_url" }, 400);
  }

  let target: string;
  try {
    target = await assertPublicHttpUrl(url);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "That URL can't be audited.";
    return json({ error: message, code: "invalid_url" }, 400);
  }

  try {
    const result = await runAudit(target);
    const recorded = await recordAudit(auth.key.uid, result, "api");
    const headers: Record<string, string> = { ...rateHeaders(rate) };
    if (recorded) headers["X-Vexora-Audit-Id"] = recorded.id;

    return json(
      {
        id: recorded?.id ?? null,
        audit: recorded?.summary ?? null,
        result,
      },
      200,
      headers
    );
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      return json(
        {
          error: "That URL redirects to an address that can't be audited.",
          code: "blocked_url",
        },
        400,
        rateHeaders(rate)
      );
    }
    console.error(
      "[api/v1/audits] scan failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      {
        error:
          "Couldn't fetch that URL. Check that the site is online and publicly reachable.",
        code: "scan_failed",
      },
      502,
      rateHeaders(rate)
    );
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await authenticate(request);
  if ("error" in auth) return auth.error;

  const rate = await consumeApiRateLimit(auth.key.keyId);
  if (!rate.allowed) {
    return json(
      { error: `Rate limit reached. Try again in ${rate.retryAfter}s.`, code: "rate_limited" },
      429,
      rateHeaders(rate)
    );
  }

  const limitParam = Number(new URL(request.url).searchParams.get("limit") ?? 20);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 100)
    : 20;

  try {
    const audits = await listAuditSummaries(auth.key.uid, limit);
    return json({ audits }, 200, rateHeaders(rate));
  } catch {
    return json(
      { error: "Audit history is temporarily unavailable.", code: "api_unavailable" },
      503,
      rateHeaders(rate)
    );
  }
}
