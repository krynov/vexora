import { NextResponse } from "next/server";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import {
  createBadgeToken,
  verifyBadgeToken,
  type BadgeTier,
} from "@/lib/report/badge-token";
import { normalizePlanId } from "@/lib/plans/config";
import { readUserPlan } from "@/lib/plans/user-plan";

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
 * Mint a short-lived signed payload for the "Badge / Embed" section.
 *
 * Only signed-in accounts can mint one. The token signs the requested score
 * together with the caller's server-resolved account tier, the attestation
 * status and issue/expiry timestamps, so the badge image route never trusts a
 * plain `?score=` query and can never be spoofed with arbitrary numbers.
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

  // Tier always comes from the stored plan, never from a query parameter.
  let tier: BadgeTier = "free";
  try {
    tier = normalizePlanId((await readUserPlan(user.uid)).effectivePlan) as BadgeTier;
  } catch {
    tier = "free";
  }

  const token = createBadgeToken(score, { tier, status: "audited" });
  const verified = verifyBadgeToken(token);
  if (!verified.valid) {
    return json({ error: "Couldn't sign the badge token." }, 500);
  }

  return json(
    {
      token,
      score: verified.score,
      tier: verified.tier,
      status: verified.status,
      iat: verified.iat,
      exp: verified.exp,
      expiresAt: new Date(verified.exp * 1000).toISOString(),
      uid: user.uid,
    },
    200
  );
}
