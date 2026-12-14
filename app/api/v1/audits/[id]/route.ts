import { NextResponse } from "next/server";
import { getAuditResult, getAuditSummary } from "@/lib/audit/history-store";
import type { AuditSummary } from "@/lib/audit/history";
import type { AuditResult } from "@/lib/audit/types";
import { isAdminAvailable, verifyApiKey, type VerifiedApiKey } from "@/lib/api-keys/keys";
import { consumeApiRateLimit } from "@/lib/api-keys/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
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
      error: json({ error: "The Vexora API is not enabled on this deployment yet.", code: "api_disabled" }, 503),
    };
  }
  const raw = bearer(request);
  if (!raw) {
    return {
      error: json(
        { error: "Missing API key. Send it as `Authorization: Bearer vx_live_...`.", code: "missing_api_key" },
        401
      ),
    };
  }
  let key: VerifiedApiKey | null = null;
  try {
    key = await verifyApiKey(raw);
  } catch {
    return {
      error: json(
        { error: "The API is temporarily unavailable. Try again shortly.", code: "api_unavailable" },
        503
      ),
    };
  }
  if (!key) {
    return {
      error: json({ error: "That API key is invalid or revoked.", code: "invalid_api_key" }, 401),
    };
  }
  return { key };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await authenticate(request);
  if ("error" in auth) return auth.error;

  const rate = await consumeApiRateLimit(auth.key.keyId);
  if (!rate.allowed) {
    return json(
      { error: `Rate limit reached. Try again in ${rate.retryAfter}s.`, code: "rate_limited" },
      429,
      { "Retry-After": String(rate.retryAfter) }
    );
  }

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return json({ error: "Invalid audit id.", code: "invalid_id" }, 400);
  }

  let summary: AuditSummary | null = null;
  let result: AuditResult | null = null;
  try {
    [summary, result] = await Promise.all([
      getAuditSummary(auth.key.uid, id),
      getAuditResult(auth.key.uid, id),
    ]);
  } catch {
    return json(
      { error: "Audit history is temporarily unavailable.", code: "api_unavailable" },
      503
    );
  }

  if (!summary || !result) {
    return json({ error: "Audit not found.", code: "not_found" }, 404);
  }

  return json({ id, audit: summary, result }, 200, {
    "X-RateLimit-Remaining": String(rate.remaining),
  });
}
