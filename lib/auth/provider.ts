// Firebase Authentication is the only auth provider. Without its public config
// the app keeps its clearly-labelled device-local preview session instead of
// pretending to have a server.

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim()
  );
}

export function isAuthConfigured(): boolean {
  return isFirebaseConfigured();
}

export function authProviderName(): "Firebase" | null {
  return isFirebaseConfigured() ? "Firebase" : null;
}

export type AuthResult =
  | {
      ok: true;
      email: string;
      name?: string;
      uid?: string;
      emailVerified?: boolean;
    }
  | {
      ok: false;
      message: string;
      code?: string | "auth/email-not-verified";
      /** Optional email/name when verification is required */
      email?: string;
      name?: string;
    };

/** Stable, UI-friendly error codes for flows that need a recovery action. */
export const AUTH_CODE_INVALID_CREDENTIAL = "auth/invalid-credential";
export const AUTH_CODE_EMAIL_IN_USE = "auth/email-already-in-use";

function firebaseErrorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
}

function friendlyFirebaseError(error: unknown): string {
  const code = firebaseErrorCode(error);

  switch (code) {
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/missing-password":
      return "Enter your password.";
    case "auth/weak-password":
      return "Use a password with at least 8 characters.";
    case "auth/email-already-in-use":
      return "An account already exists for this email. Sign in instead, or continue with the Google/GitHub button if that's how you signed up.";
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-login-credentials":
      return "Email or password didn't match. If you created this account with Google or GitHub, use those buttons below. To set or reset a password, choose Forgot password.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a minute and try again.";
    case "auth/network-request-failed":
      return "Couldn't reach Firebase. Check your connection and try again.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Allow popups for this site and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was cancelled.";
    case "auth/account-exists-with-different-credential":
      return "That email already uses a different sign-in method. Try that provider first.";
    case "auth/operation-not-allowed":
      return "That sign-in method isn't enabled in Firebase yet.";
    case "auth/unauthorized-domain":
      return "This domain isn't authorised in Firebase Authentication settings yet. Use Sign in with Email instead.";
    case "auth/internal-error":
      return "Sign-in service error. Try 'Sign in with email' below, or allow popups and try again.";
    case "auth/requires-recent-login":
      return "Please sign in again to continue.";
    default:
      return error instanceof Error ? error.message : "Something went wrong. Try again.";
  }
}

export type SocialSignInResult = {
  started: boolean;
  message?: string;
  email?: string;
  name?: string;
  uid?: string;
  emailVerified?: boolean;
};

/**
 * Google and GitHub sign-in use Firebase Auth popups only. There is no
 * fallback to any other auth service: if the popup is blocked or fails, the
 * error is returned to the page.
 */
export async function startSocialSignIn(
  provider: "google" | "github"
): Promise<SocialSignInResult> {
  if (!isFirebaseConfigured()) {
    return {
      started: false,
      message: `${provider === "google" ? "Google" : "GitHub"} sign-in isn't configured on this deployment yet. Email sign-in works now.`,
    };
  }

  try {
    const [{ auth }, authModule] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/auth"),
    ]);
    const credential =
      provider === "google"
        ? new authModule.GoogleAuthProvider()
        : new authModule.GithubAuthProvider();

    if (provider === "google") {
      credential.setCustomParameters({ prompt: "select_account" });
    } else {
      // GitHub only returns the account email when this scope is requested.
      credential.addScope("user:email");
    }

    const result = await authModule.signInWithPopup(auth, credential);
    const user = result.user;
    if (!user.email) {
      return {
        started: false,
        message: "That account didn't share an email address. Try another sign-in method.",
      };
    }
    return {
      started: true,
      email: user.email,
      name: user.displayName ?? undefined,
      uid: user.uid,
      // Google/GitHub only return verified mailbox addresses here.
      emailVerified: user.emailVerified,
    };
  } catch (error) {
    return { started: false, message: friendlyFirebaseError(error) };
  }
}

export async function updateDisplayName(name: string): Promise<boolean> {
  if (!isFirebaseConfigured()) return false;
  try {
    const [{ auth }, { updateProfile }] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/auth"),
    ]);
    if (!auth.currentUser) return false;
    await updateProfile(auth.currentUser, { displayName: name.trim() || null });
    return true;
  } catch {
    return false;
  }
}

export async function resendVerificationEmail(): Promise<AuthResult> {
  if (!isFirebaseConfigured()) {
    return { ok: false, message: "Verification emails are only available for hosted accounts." };
  }
  try {
    const [{ auth }, { sendEmailVerification }] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/auth"),
    ]);
    const user = auth.currentUser;
    if (!user?.email) return { ok: false, message: "Sign in first to verify your email." };
    if (user.emailVerified) return { ok: true, email: user.email };
    await sendEmailVerification(user, {
      url: `${window.location.origin}/verify-email`,
    });
    return { ok: true, email: user.email };
  } catch (error) {
    return { ok: false, message: friendlyFirebaseError(error) };
  }
}

export async function deleteFirebaseAccount(): Promise<AuthResult> {
  if (!isFirebaseConfigured()) {
    return { ok: false, message: "Account deletion is only available for hosted accounts." };
  }
  try {
    const [{ auth }, { deleteUser }] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/auth"),
    ]);
    const user = auth.currentUser;
    if (!user) return { ok: false, message: "Sign in again, then delete your account." };

    // Erase server-side data (audit history, API keys) before the account, since
    // the browser cannot write to those collections. If the Admin SDK isn't
    // configured there is nothing stored, so a 503 is not a failure.
    try {
      const { getAuthHeaders } = await import("@/lib/auth/client-token");
      const headers = await getAuthHeaders(true);
      const response = await fetch("/api/account/purge", { method: "POST", headers });
      if (!response.ok && response.status !== 503) {
        return {
          ok: false,
          message: "Couldn't erase your stored data. Try again in a moment.",
        };
      }
    } catch {
      return {
        ok: false,
        message: "Couldn't reach Vexora to erase your data. Check your connection and try again.",
      };
    }

    const email = user.email ?? "";
    await deleteUser(user);
    return { ok: true, email };
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code ?? "")
        : "";
    if (code === "auth/requires-recent-login") {
      return {
        ok: false,
        message: "For security, sign out, sign in again, then delete your account.",
      };
    }
    return { ok: false, message: friendlyFirebaseError(error) };
  }
}

export async function sendPasswordResetEmail(email: string): Promise<AuthResult> {
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      message: "Automated password reset isn't configured on this deployment yet.",
    };
  }
  try {
    const [{ auth }, { sendPasswordResetEmail: firebaseSendPasswordResetEmail }] =
      await Promise.all([import("@/lib/firebase"), import("firebase/auth")]);
    await firebaseSendPasswordResetEmail(auth, email, {
      url: `${window.location.origin}/sign-in?reset=1`,
      handleCodeInApp: false,
    });
    return { ok: true, email };
  } catch (error) {
    const code = firebaseErrorCode(error);
    // With email-enumeration protection Firebase reports success even for
    // unknown addresses. Match that here so the form can't be used to probe
    // which emails have accounts.
    if (code === "auth/user-not-found") return { ok: true, email };
    return { ok: false, message: friendlyFirebaseError(error), code: code || undefined };
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<AuthResult> {
  if (!isFirebaseConfigured()) {
    return { ok: false, message: "Sign-in isn't configured on this deployment yet." };
  }

  try {
    const [{ auth }, { signInWithEmailAndPassword }] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/auth"),
    ]);
    const credential = await signInWithEmailAndPassword(auth, email, password);
    return {
      ok: true,
      email: credential.user.email ?? email,
      name: credential.user.displayName ?? undefined,
      uid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
    };
  } catch (error) {
    return {
      ok: false,
      message: friendlyFirebaseError(error),
      code: firebaseErrorCode(error) || undefined,
    };
  }
}

export async function signUpWithEmailPassword(
  name: string,
  email: string,
  password: string
): Promise<AuthResult | { ok: true; needsConfirmation: true; email: string; name?: string }> {
  if (!isFirebaseConfigured()) {
    return { ok: false, message: "Account creation isn't configured on this deployment yet." };
  }

  try {
    const [{ auth }, { createUserWithEmailAndPassword, sendEmailVerification, updateProfile }] =
      await Promise.all([import("@/lib/firebase"), import("firebase/auth")]);
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    const trimmedName = name.trim();

    if (trimmedName) {
      try {
        await updateProfile(credential.user, { displayName: trimmedName });
      } catch {
        // The account already exists; a missing display name is not fatal.
      }
    }

    // Best-effort verification mail. The user is signed in immediately, which
    // matches Firebase's default email/password behaviour. The continue URL
    // keeps the branded flow and returns people to their settings page.
    void sendEmailVerification(credential.user, {
      url: `${window.location.origin}/verify-email`,
    }).catch(() => {});

    return {
      ok: true,
      email: credential.user.email ?? email,
      name: trimmedName || undefined,
      uid: credential.user.uid,
      emailVerified: credential.user.emailVerified,
    };
  } catch (error) {
    return {
      ok: false,
      message: friendlyFirebaseError(error),
      code: firebaseErrorCode(error) || undefined,
    };
  }
}
