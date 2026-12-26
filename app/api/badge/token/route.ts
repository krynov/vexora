import { NextResponse } from "next/server";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import { createBadgeToken } from "@/lib/report/badge-token";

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
 * Mint a short-lived signed score token for the "Share & badge" embeds.
 * Only signed-in accounts can mint one, so the badge image route can trust
 * the score without exposing BADGE_SIGNING_SECRET to the browser.
 */
export async function GET(request: Request): Promise<NextResponse> {
  let user;
  try {
    user = await verifyRequestUser(request);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return json({ error: error.message, code: "unauthorized" }, error.status);
    }
    return json({ error: "Couldn't verify your session.", code: "auth_unavailable" }, 503);
  }

  const raw = new URL(request.url).searchParams.get("score")?.trim() ?? "";
  const parsed = raw === "" ? Number.NaN : Number(raw);
  if (!Number.isFinite(parsed)) {
    return json({ error: "A numeric score is required." }, 400);
  }
  const score = Math.max(0, Math.min(10, Math.round(parsed * 10) / 10));

  return json(
    {
      token: createBadgeToken(score),
      score,
      uid: user.uid,
    },
    200
  );
}
