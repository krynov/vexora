import { NextResponse } from "next/server";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import { getPlan } from "@/lib/plans/config";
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
 * Effective plan for the signed-in account. Used by /pricing and /settings to
 * mark the current plan and show expiry. The browser mirror is never trusted:
 * the Firebase ID token is verified and Firestore is read server-side.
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

  const snapshot = await readUserPlan(user.uid);
  const definition = getPlan(snapshot.effectivePlan);

  return json(
    {
      uid: user.uid,
      email: user.email,
      plan: snapshot.effectivePlan,
      effectivePlan: snapshot.effectivePlan,
      storedPlan: snapshot.storedPlan,
      planExpiresAt: snapshot.planExpiresAt,
      planExpiresAtIso:
        snapshot.planExpiresAt !== null
          ? new Date(snapshot.planExpiresAt).toISOString()
          : null,
      billingProvider: snapshot.billingProvider,
      expired: snapshot.expired,
      limits: {
        auditsPerDay: definition.auditsPerDay,
        apiRequestsPerMinute: definition.apiRequestsPerMinute,
      },
    },
    200
  );
}
