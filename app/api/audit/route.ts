import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { assertPublicHttpUrl, BlockedUrlError } from "@/lib/audit/guard";
import {
  auditQuotaErrorBody,
  auditQuotaHeaders,
  consumeAuditQuota,
} from "@/lib/audit/quota";
import { normalizePlanId, type PlanId } from "@/lib/plans/config";
import { readUserPlan } from "@/lib/plans/user-plan";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import { recordAudit } from "@/lib/audit/history-store";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import {
  captchaErrorBody,
  captchaErrorStatus,
  getClientIp,
  verifyTurnstileToken,
} from "@/lib/bot/turnstile";

// DNS + TLS + token verification need Node's built-in modules — not available
// on Edge.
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

export async function POST(req: Request) {
  // 1. Identity first. A signed token from the auth provider — not the local
  //    UI mirror — decides who is calling, whether the email is verified, and
  //    which account quota to charge.
  let user;
  try {
    user = await verifyRequestUser(req);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return json({ error: error.message }, error.status);
    }
    console.error(
      "[audit] auth check failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't verify your session. Sign in again and retry." },
      503
    );
  }

  // 2. Validate the request payload before touching the network.
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return json({ error: error.message }, 413);
    }
    if (error instanceof UnsupportedMediaTypeError) {
      return json({ error: error.message }, 415);
    }
    return json({ error: "Invalid request body." }, 400);
  }

  const url = (body as { url?: unknown } | null)?.url;
  if (!url || typeof url !== "string") {
    return json({ error: "A 'url' field is required." }, 400);
  }
  if (url.length > MAX_URL_LENGTH) {
    return json({ error: "That URL is too long to audit." }, 400);
  }

  let target: string;
  try {
    target = await assertPublicHttpUrl(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "That URL can't be audited.";
    return json({ error: message }, 400);
  }

  // 3. Bot verification, when configured. Checked before quota so an unverified
  //    caller never burns a signed-in account's scan allowance.
  const captcha = await verifyTurnstileToken(
    (body as { captchaToken?: unknown } | null)?.captchaToken,
    getClientIp(req),
    "audit"
  );
  if (!captcha.ok) {
    return json(
      captchaErrorBody(captcha.reason),
      captchaErrorStatus(captcha.reason)
    );
  }

  // 4. Charge one scan only after the target passed validation. The plan is
  //    resolved server-side from Firestore (expired paid plans auto-downgrade
  //    to free). Reservations are atomic, so parallel requests cannot
  //    overspend the account's daily allowance.
  let plan: PlanId = "free";
  try {
    plan = normalizePlanId((await readUserPlan(user.uid)).effectivePlan);
  } catch {
    plan = "free";
  }
  const quota = await consumeAuditQuota(user.uid, plan);
  if (!quota.allowed) {
    return json(auditQuotaErrorBody(quota), 402, auditQuotaHeaders(quota));
  }

  try {
    const result = await runAudit(target);
    // Persist to the account's audit history (dashboard). Best-effort: a
    // storage hiccup never fails the scan the person just waited for.
    const recorded = await recordAudit(user.uid, result, "app");
    const headers: Record<string, string> = { ...auditQuotaHeaders(quota) };
    if (recorded) headers["X-Vexora-Audit-Id"] = recorded.id;
    return json(result, 200, headers);
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      // A redirect tried to leave the public network. Keep the reason generic
      // so the endpoint can't be used to probe for internal hosts.
      return json(
        { error: "That URL redirects to an address that can't be audited." },
        400,
        auditQuotaHeaders(quota)
      );
    }

    // Don't return raw socket/DNS errors: they can disclose internal
    // hostnames, ports, or network reachability.
    console.error(
      "[audit] scan failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      {
        error:
          "Couldn't fetch that URL. Check that the site is online and publicly reachable.",
      },
      502,
      auditQuotaHeaders(quota)
    );
  }
}
