import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { resolveUidByEmail } from "@/lib/admin/users";
import { peekAuditQuota } from "@/lib/audit/quota";
import { buildPlanPreview, parsePreviewQuery } from "@/lib/plans/preview";
import { peekUserPlan } from "@/lib/plans/user-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Read-only plan and quota preview used by `/admin/plans` before submitting.
 *
 * `GET /api/admin/plans/preview?identifier=<uid|email>` (also accepts `uid`
 * or `email`). Resolves emails through Firebase Auth, then returns the stored
 * and effective plan, expiry with days remaining, billing provider and today's
 * shared audit usage (`used/limit`) for the effective plan. Nothing is
 * written: expired plans are not auto-downgraded and the quota is not
 * incremented.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) {
    return json(
      {
        error:
          auth.code === "admin_not_configured"
            ? "Admin preview endpoint is not configured (ADMIN_API_KEY missing)."
            : auth.error,
        code: auth.code,
      },
      auth.status
    );
  }

  const target = parsePreviewQuery(new URL(request.url).searchParams);
  if (!target.ok) {
    return json({ error: target.error, code: target.code }, 400);
  }

  let uid: string;
  if (target.target.kind === "email") {
    const resolved = await resolveUidByEmail(target.target.value);
    if (!resolved.ok) {
      return json({ error: resolved.error, code: resolved.code }, resolved.status);
    }
    uid = resolved.uid;
  } else {
    uid = target.target.value;
  }

  const now = Date.now();
  const peeked = await peekUserPlan(uid, { now });
  if (!peeked.ok) {
    return json({ error: peeked.error, code: peeked.code }, peeked.status);
  }

  const usage = await peekAuditQuota(uid, now);
  const preview = buildPlanPreview({
    target: target.target,
    uid,
    userExists: peeked.userExists,
    snapshot: {
      plan: peeked.normalized.plan,
      storedPlan: peeked.normalized.storedPlan,
      planExpiresAt: peeked.normalized.planExpiresAt,
      billingProvider: peeked.normalized.billingProvider,
      expired: peeked.normalized.expired,
    },
    usage,
    now,
  });

  return json({ ok: true, preview }, 200);
}
