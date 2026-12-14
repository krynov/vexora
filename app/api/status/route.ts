import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * Deployment status for the server-side half of Vexora.
 *
 * The dashboard, audit history and developer API all need the Firebase Admin
 * SDK. A missing or malformed service account used to be invisible from the
 * outside: requests just failed with 401 like any other unauthenticated call.
 * This endpoint performs one tiny read so a misconfigured deployment is
 * obvious at a glance.
 *
 * No secrets are exposed — only whether the backend can reach Firestore.
 */

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const db = await getAdminDb();

  if (!db) {
    return NextResponse.json(
      { ok: true, admin: "unconfigured" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    // One empty-collection read proves the credentials actually work.
    await db.collection("apiKeys").limit(1).get();
  } catch {
    return NextResponse.json(
      { ok: true, admin: "error" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { ok: true, admin: "ready" },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
