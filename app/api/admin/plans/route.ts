import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { resolveUidByEmail } from "@/lib/admin/users";
import { parseAdminPlanRequest } from "@/lib/plans/admin";
import {
  PLAN_AUDIT_LOG_DEFAULT_LIMIT,
  PLAN_AUDIT_LOG_MAX_LIMIT,
} from "@/lib/plans/audit-log";
import { listPlanAuditLogs } from "@/lib/plans/audit-log-store";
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

function authFailure(
  auth: Extract<ReturnType<typeof verifyAdminRequest>, { ok: false }>
): NextResponse {
  return json(
    {
      error:
        auth.code === "admin_not_configured"
          ? "Admin plan endpoint is not configured (ADMIN_API_KEY missing)."
          : auth.error,
      code: auth.code,
    },
    auth.status
  );
}

function parseLimit(url: URL): number | null {
  const raw = url.searchParams.get("limit");
  if (raw === null || raw.trim() === "") return PLAN_AUDIT_LOG_DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > PLAN_AUDIT_LOG_MAX_LIMIT
  ) {
    return null;
  }
  return value;
}

/**
 * Recent manual plan changes for the admin panel, newest first.
 * Auth: key header (`Authorization: Bearer` / `x-admin-key`) or admin cookie.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return authFailure(auth);

  const limit = parseLimit(new URL(request.url));
  if (limit === null) {
    return json(
      {
        error: `limit must be a whole number between 1 and ${PLAN_AUDIT_LOG_MAX_LIMIT}.`,
        code: "invalid_limit",
      },
      400
    );
  }

  const result = await listPlanAuditLogs({ limit });
  if (!result.ok) {
    return json({ error: result.error, code: result.code }, result.status);
  }
  return json({ auditLogs: result.logs }, 200);
}

/**
 * Protected manual/local upgrade endpoint.
 *
 * `POST` or `PATCH /api/admin/plans` with either an admin key header
 * (`Authorization: Bearer $ADMIN_API_KEY` or `x-admin-key`) or the admin
 * session cookie minted by `POST /api/admin/session`.
 * Body: `{ uid | email, plan: "free"|"growth"|"pro", planExpiresAt? | extendDays?,
 * billingProvider?, ticketRef?, note? }`.
 *
 * Every mutation writes the user entitlement and a `planAuditLogs` entry in a
 * single Firestore transaction. Requires ADMIN_API_KEY and Firebase Admin.
 */
async function handle(request: Request): Promise<NextResponse> {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return authFailure(auth);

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

  let targetUid = parsed.value.uid;
  if (!targetUid) {
    if (!parsed.value.email) {
      return json(
        { error: "A valid user uid or email is required.", code: "invalid_uid" },
        400
      );
    }
    const resolved = await resolveUidByEmail(parsed.value.email);
    if (!resolved.ok) {
      return json({ error: resolved.error, code: resolved.code }, resolved.status);
    }
    targetUid = resolved.uid;
  }

  const result = await applyUserPlanChange({
    uid: targetUid,
    plan: parsed.value.plan,
    planExpiresAt: parsed.value.planExpiresAt,
    extendDays: parsed.value.extendDays,
    billingProvider: parsed.value.billingProvider,
    note: parsed.value.note,
    ticketRef: parsed.value.ticketRef,
    actor: auth.method === "session" ? "admin_session" : "admin_api",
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
