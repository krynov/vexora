import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { buildBattle } from "@/lib/audit/battle";
import { assertPublicHttpUrl, BlockedUrlError } from "@/lib/audit/guard";
import {
  auditQuotaHeaders,
  consumeAuditQuota,
  formatQuotaWait,
  type AuditQuota,
} from "@/lib/audit/quota";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import {
  captchaErrorBody,
  captchaErrorStatus,
  getClientIp,
  verifyTurnstileToken,
} from "@/lib/bot/turnstile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

function quotaBody(quota: AuditQuota): Record<string, string | number> {
  return {
    error: `You've used all ${quota.limit} free audits for this account. Your next scan unlocks in ${formatQuotaWait(
      quota.retryAfter
    )}.`,
    limit: quota.limit,
    remaining: 0,
    retryAfter: quota.retryAfter,
  };
}

function readUrl(body: unknown, field: string): string | null {
  const value = (body as Record<string, unknown> | null)?.[field];
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  return trimmed;
}

export async function POST(req: Request) {
  // 1. Signed-in, email-verified caller decides the quota bucket.
  let user;
  try {
    user = await verifyRequestUser(req);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return json({ error: error.message }, error.status);
    }
    console.error(
      "[battle] auth check failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "Couldn't verify your session. Sign in again and retry." }, 503);
  }

  // 2. Parse and validate both URLs before spending a scan from the quota.
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return json({ error: error.message }, 413);
    if (error instanceof UnsupportedMediaTypeError) return json({ error: error.message }, 415);
    return json({ error: "Invalid request body." }, 400);
  }

  const yourInput = readUrl(body, "url");
  const competitorInput = readUrl(body, "competitorUrl");
  if (!yourInput) {
    return json({ error: "A 'url' field is required for your site." }, 400);
  }
  if (!competitorInput) {
    return json({ error: "A 'competitorUrl' field is required for the competitor." }, 400);
  }

  let yourTarget: string;
  let competitorTarget: string;
  try {
    [yourTarget, competitorTarget] = await Promise.all([
      assertPublicHttpUrl(yourInput),
      assertPublicHttpUrl(competitorInput),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "One of those URLs can't be audited.";
    return json({ error: message }, 400);
  }

  if (new URL(yourTarget).hostname === new URL(competitorTarget).hostname) {
    return json({ error: "Pick two different sites to compare." }, 400);
  }

  // Bot verification, when configured. Checked before quota so a rejected
  // caller never burns a signed-in account's scan allowance.
  const captcha = await verifyTurnstileToken(
    (body as { captchaToken?: unknown } | null)?.captchaToken,
    getClientIp(req),
    "battle"
  );
  if (!captcha.ok) {
    return json(
      captchaErrorBody(captcha.reason),
      captchaErrorStatus(captcha.reason)
    );
  }

  // 3. A battle is one scan from the account quota, charged atomically up front.
  const quota = await consumeAuditQuota(user.uid);
  if (!quota.allowed) {
    return json(quotaBody(quota), 429, auditQuotaHeaders(quota));
  }

  try {
    // Both sites are fetched through the same SSRF-guarded engine.
    const [yours, competitor] = await Promise.all([
      runAudit(yourTarget),
      runAudit(competitorTarget),
    ]);
    return json(
      { yours, competitor, summary: buildBattle(yours, competitor) },
      200,
      auditQuotaHeaders(quota)
    );
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      return json(
        { error: "One of those URLs redirects to an address that can't be audited." },
        400,
        auditQuotaHeaders(quota)
      );
    }

    console.error(
      "[battle] scan failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      {
        error:
          "Couldn't fetch one of those sites. Check that both are online and publicly reachable.",
      },
      502,
      auditQuotaHeaders(quota)
    );
  }
}
