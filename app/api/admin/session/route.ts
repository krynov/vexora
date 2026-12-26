import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  createAdminSession,
  readAdminApiKey,
  verifyAdminKey,
  verifyAdminRequest,
} from "@/lib/admin/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

function configuredFailure(): NextResponse {
  return json(
    {
      authenticated: false,
      code: "admin_not_configured",
      error: "Admin access is not configured (ADMIN_API_KEY missing).",
    },
    503
  );
}

/**
 * Current admin session status, checked from the HttpOnly cookie (or a key
 * header for curl). A missing session is a normal signed-out state, not an
 * error, so clients can render the unlock form without a noisy 401.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = verifyAdminRequest(request);
  if (auth.ok) {
    return json(
      {
        authenticated: true,
        method: auth.method,
        ...(auth.expiresAt ? { expiresAt: auth.expiresAt } : {}),
      },
      200
    );
  }
  if (auth.status === 503) return configuredFailure();
  return json({ authenticated: false }, 200);
}

async function readCredential(request: Request): Promise<
  | { ok: true; value: string }
  | { ok: false; response: NextResponse }
> {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    const value = match?.[1]?.trim() ?? "";
    if (value) return { ok: true, value };
  }

  const headerKey = request.headers.get("x-admin-key")?.trim();
  if (headerKey) return { ok: true, value: headerKey };

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: json({ error: "Request body is too large.", code: "payload_too_large" }, 413),
    };
  }

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return {
      ok: false,
      response: json({ error: "Couldn't read the request body.", code: "invalid_body" }, 400),
    };
  }
  if (raw.length > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: json({ error: "Request body is too large.", code: "payload_too_large" }, 413),
    };
  }
  if (!raw.trim()) return { ok: true, value: "" };

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      response: json({ error: "Request body must be valid JSON.", code: "invalid_json" }, 400),
    };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      response: json({ error: "Send a JSON object with the admin key.", code: "invalid_body" }, 400),
    };
  }

  const record = body as Record<string, unknown>;
  const candidate = record.key ?? record.adminKey ?? record.admin_api_key;
  return { ok: true, value: typeof candidate === "string" ? candidate.trim() : "" };
}

/**
 * Unlock the admin panel. Exchanges `ADMIN_API_KEY` for a short-lived signed
 * HttpOnly session cookie; the key itself is never stored in browser storage
 * or returned in the response.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const adminKey = readAdminApiKey();
  if (!adminKey) return configuredFailure();

  const credential = await readCredential(request);
  if (!credential.ok) return credential.response;

  if (!verifyAdminKey(credential.value, adminKey)) {
    return json(
      { error: "Unauthorized.", code: "unauthorized" },
      401,
      { "WWW-Authenticate": "Bearer" }
    );
  }

  const session = createAdminSession(adminKey);
  const response = json(
    { ok: true, authenticated: true, expiresAt: session.expiresAt },
    200
  );
  response.cookies.set(
    ADMIN_SESSION_COOKIE,
    session.token,
    adminSessionCookieOptions()
  );
  return response;
}

/** Lock the admin panel by expiring the session cookie. */
export async function DELETE(): Promise<NextResponse> {
  const response = json({ ok: true, authenticated: false }, 200);
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    ...adminSessionCookieOptions({ maxAge: 0 }),
    expires: new Date(0),
  });
  return response;
}
