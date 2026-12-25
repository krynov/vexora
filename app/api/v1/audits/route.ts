import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { assertPublicHttpUrl, BlockedUrlError } from "@/lib/audit/guard";
import {
  auditQuotaErrorBody,
  auditQuotaHeaders,
  consumeAuditQuota,
  type AuditQuota,
} from "@/lib/audit/quota";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import { listAuditSummaries, recordAudit } from "@/lib/audit/history-store";
import {
  apiJson,
  authenticateDeveloperApi,
} from "@/lib/api-keys/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_URL_LENGTH = 2048;
const MAX_BODY_BYTES = 4_096;

function dailyQuotaHeaders(quota: AuditQuota): Record<string, string> {
  return {
    "X-RateLimit-Daily-Limit": String(quota.limit),
    "X-RateLimit-Daily-Remaining": String(Math.max(0, quota.remaining)),
    "X-RateLimit-Daily-Reset": String(quota.resetAt),
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = await authenticateDeveloperApi(request);
  if (!auth.ok) return auth.response;

  const authHeaders: Record<string, string> = { ...auth.headers };

  let body: unknown;
  try {
    body = await readJsonBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return apiJson({ error: error.message }, 413, authHeaders);
    }
    if (error instanceof UnsupportedMediaTypeError) {
      return apiJson({ error: error.message }, 415, authHeaders);
    }
    return apiJson({ error: "Invalid request body." }, 400, authHeaders);
  }

  const url = (body as { url?: unknown } | null)?.url;
  if (!url || typeof url !== "string") {
    return apiJson({ error: "A `url` field is required.", code: "invalid_url" }, 400, authHeaders);
  }
  if (url.length > MAX_URL_LENGTH) {
    return apiJson({ error: "That URL is too long to audit.", code: "invalid_url" }, 400, authHeaders);
  }

  let target: string;
  try {
    target = await assertPublicHttpUrl(url);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "That URL can't be audited.";
    return apiJson({ error: message, code: "invalid_url" }, 400, authHeaders);
  }

  // A scan costs real work and shares the account's plan daily allowance
  // (free 2, growth 5, pro 8) with web audits. Charge after validation so bad
  // input never burns quota.
  const quota = await consumeAuditQuota(auth.key.uid, auth.plan);
  const dailyHeaders = dailyQuotaHeaders(quota);
  const headers: Record<string, string> = {
    ...authHeaders,
    ...auditQuotaHeaders(quota),
    ...dailyHeaders,
  };
  if (!quota.allowed) {
    return apiJson(auditQuotaErrorBody(quota), 402, headers);
  }

  try {
    const result = await runAudit(target);
    const recorded = await recordAudit(auth.key.uid, result, "api");
    const responseHeaders: Record<string, string> = { ...headers };
    if (recorded) responseHeaders["X-Vexora-Audit-Id"] = recorded.id;

    return apiJson(
      {
        id: recorded?.id ?? null,
        audit: recorded?.summary ?? null,
        result,
      },
      200,
      responseHeaders
    );
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      return apiJson(
        {
          error: "That URL redirects to an address that can't be audited.",
          code: "blocked_url",
        },
        400,
        headers
      );
    }
    console.error(
      "[api/v1/audits] scan failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return apiJson(
      {
        error:
          "Couldn't fetch that URL. Check that the site is online and publicly reachable.",
        code: "scan_failed",
      },
      502,
      headers
    );
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await authenticateDeveloperApi(request);
  if (!auth.ok) return auth.response;

  const limitParam = Number(new URL(request.url).searchParams.get("limit") ?? 20);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 100)
    : 20;

  try {
    const audits = await listAuditSummaries(auth.key.uid, limit);
    return apiJson({ audits }, 200, auth.headers);
  } catch {
    return apiJson(
      { error: "Audit history is temporarily unavailable.", code: "api_unavailable" },
      503,
      auth.headers
    );
  }
}
