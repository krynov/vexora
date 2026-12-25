import { NextResponse } from "next/server";
import { readAdminApiKey, verifyAdminBearer } from "@/lib/contact/tickets";
import { parseAdminPlanRequest } from "@/lib/plans/admin";
import { applyUserPlanChange } from "@/lib/plans/user-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_384;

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
 * Protected manual/local upgrade endpoint.
 *
 * `POST` or `PATCH /api/admin/plans` with `Authorization: Bearer $ADMIN_API_KEY`.
 * Body: `{ uid, plan: "free"|"growth"|"pro", planExpiresAt? | extendDays?,
 * billingProvider?, note? }`.
 *
 * Every mutation writes the user entitlement and a `planAuditLogs` entry in a
 * single Firestore transaction. Requires ADMIN_API_KEY and Firebase Admin.
 */
async function handle(request: Request): Promise<NextResponse> {
  const adminKey = readAdminApiKey();
  if (!adminKey) {
    return json(
      {
        error: "Admin plan endpoint is not configured (ADMIN_API_KEY missing).",
        code: "admin_not_configured",
      },
      503
    );
  }
  if (!verifyAdminBearer(request.headers.get("authorization"), adminKey)) {
    return json({ error: "Unauthorized.", code: "unauthorized" }, 401);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json({ error: "Couldn't read request body.", code: "invalid_body" }, 400);
  }
  if (raw.length > MAX_BODY_BYTES) {
    return json({ error: "Request body is too large.", code: "payload_too_large" }, 413);
  }

  let body: unknown;
  try {
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return json({ error: "Request body must be valid JSON.", code: "invalid_json" }, 400);
  }

  const parsed = parseAdminPlanRequest(body, Date.now());
  if (!parsed.ok) {
    return json({ error: parsed.error, code: parsed.code }, 400);
  }

  const result = await applyUserPlanChange({
    uid: parsed.value.uid,
    plan: parsed.value.plan,
    planExpiresAt: parsed.value.planExpiresAt,
    extendDays: parsed.value.extendDays,
    billingProvider: parsed.value.billingProvider,
    note: parsed.value.note,
    actor: "admin_api",
    source: "admin_plans",
    action:
      parsed.value.extendDays !== undefined
        ? "extend"
        : parsed.value.plan === "free"
          ? "downgrade"
          : "assign",
  });

  if (!result.ok) {
    return json({ error: result.error, code: result.code }, result.status);
  }

  return json(
    {
      ok: true,
      uid: result.uid,
      action: result.action,
      plan: result.plan,
      planExpiresAt: result.planExpiresAt,
      billingProvider: result.billingProvider,
      previous: result.previous,
      auditLogId: result.logId,
    },
    200
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  return handle(request);
}

export async function PATCH(request: Request): Promise<NextResponse> {
  return handle(request);
}
