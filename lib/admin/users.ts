import { getAdminAuth } from "@/lib/firebase/admin";

/**
 * Resolve the Firebase uid behind an email address entered in the admin
 * panel. Uses the Admin SDK's Auth lookup; the uid is then passed to the
 * normal Firestore plan writer.
 */

export type ResolveUidByEmailResult =
  | { ok: true; uid: string }
  | {
      ok: false;
      status: 400 | 404 | 503;
      code: string;
      error: string;
    };

type AuthLookup = {
  getUserByEmail(email: string): Promise<{ uid: string }>;
};

export async function resolveUidByEmail(
  email: string,
  deps: { auth?: AuthLookup | null } = {}
): Promise<ResolveUidByEmailResult> {
  const normalised = email.trim().toLowerCase();
  if (!normalised || normalised.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalised)) {
    return {
      ok: false,
      status: 400,
      code: "invalid_email",
      error: "Enter a valid email address.",
    };
  }

  const auth = deps.auth !== undefined ? deps.auth : await getAdminAuth();
  if (!auth) {
    return {
      ok: false,
      status: 503,
      code: "auth_unavailable",
      error:
        "Account lookup isn't configured on this deployment (Firebase Admin SDK missing).",
    };
  }

  try {
    const user = await auth.getUserByEmail(normalised);
    if (!user || typeof user.uid !== "string" || !user.uid.trim()) {
      return {
        ok: false,
        status: 503,
        code: "auth_lookup_failed",
        error: "Couldn't resolve that email to an account. Try again.",
      };
    }
    return { ok: true, uid: user.uid.trim() };
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";

    if (code === "auth/user-not-found") {
      return {
        ok: false,
        status: 404,
        code: "user_not_found",
        error: "No Vexora account uses that email address.",
      };
    }
    if (code === "auth/invalid-email") {
      return {
        ok: false,
        status: 400,
        code: "invalid_email",
        error: "Enter a valid email address.",
      };
    }

    console.error(
      "[admin/users] email lookup failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      ok: false,
      status: 503,
      code: "auth_lookup_failed",
      error: "Couldn't look up that email right now. Try again in a moment.",
    };
  }
}
