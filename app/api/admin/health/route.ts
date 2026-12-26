import { NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/admin/auth";
import { checkOpsHealth } from "@/lib/admin/health";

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
 * Ops health for the `/admin` overview strip.
 *
 * Reports Redis reachability, Lemon Squeezy webhook configuration and
 * Firestore status only — never URLs, tokens or signing secrets.
 * Auth: admin key header or the signed admin session cookie.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) {
    return json(
      {
        error:
          auth.code === "admin_not_configured"
            ? "Admin health endpoint is not configured (ADMIN_API_KEY missing)."
            : auth.error,
        code: auth.code,
      },
      auth.status
    );
  }

  const health = await checkOpsHealth();
  return json({ ok: true, health }, 200);
}
