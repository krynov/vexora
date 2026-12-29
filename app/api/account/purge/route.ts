import { NextResponse } from "next/server";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import { getAdminDb } from "@/lib/firebase/admin";

/**
 * Erase everything Vexora stores for the signed-in account.
 *
 * Called right before the browser deletes the Firebase Auth user. Firestore
 * rules make history and API keys read-only for clients, so this has to be a
 * server route with the Admin SDK.
 *
 * When the Admin SDK isn't configured there is no server-side data at all and
 * the route reports success without doing anything.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USER_COLLECTIONS = ["audits", "auditResults", "reports"] as const;

function json(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  let user;
  try {
    user = await verifyRequestUser(request);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Couldn't verify your session." }, 503);
  }

  const db = await getAdminDb();
  if (!db) return json({ ok: true, purged: false }, 200);

  try {
    const userRef = db.collection("users").doc(user.uid);

    for (const name of USER_COLLECTIONS) {
      await db.recursiveDelete(userRef.collection(name));
    }
    await db.recursiveDelete(userRef);

    // API keys live top-level (keyed by id) so they can be verified without a
    // uid lookup; remove the ones that belong to this account.
    const keys = await db.collection("apiKeys").where("uid", "==", user.uid).get();
    await Promise.all(
      keys.docs.map((doc: QueryDocumentSnapshot) => doc.ref.delete())
    );

    // Shared-report Tracking IDs are top-level too; delete the ones minted
    // from this account.
    const tracked = await db.collection("trackingIds").where("uid", "==", user.uid).get();
    await Promise.all(
      tracked.docs.map((doc: QueryDocumentSnapshot) => doc.ref.delete())
    );
  } catch (error) {
    console.error(
      "[api/account/purge] failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "Couldn't erase your stored data. Try again." }, 500);
  }

  return json({ ok: true, purged: true }, 200);
}
