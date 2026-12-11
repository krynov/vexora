// Lightweight client-side session mirror.
//
// The UI reads this to decide what to show; it is NOT a security boundary.
// Firebase Auth owns the real session when configured, and this mirror keeps
// the header, settings and gated pages in sync. Without Firebase it doubles as
// the clearly-labelled device-local preview session.

import { isFirebaseConfigured } from "@/lib/auth/provider";
import { clearSavedReports } from "@/lib/report/store";
import { resetReportOwner } from "@/lib/report/cloud";

export const SESSION_KEY = "vexora_session";
export const SESSION_EVENT = "vexora:session";

export interface SessionInfo {
  email: string;
  name?: string;
  at: number;
  /** Provider account id. Used only for UI; the API verifies the token itself. */
  uid?: string;
  /**
   * Mirror of the provider's email-verification state. `undefined` means an old
   * or device-local session that predates verification tracking. The audit API
   * always re-checks the signed token, so this is a UX hint, not the boundary.
   */
  emailVerified?: boolean;
}

/** Turn a serialized session (or null) into a validated object. */
export function parseSession(raw: string | null): SessionInfo | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionInfo>;
    if (typeof parsed?.email !== "string" || !parsed.email) return null;
    return {
      email: parsed.email,
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      at: typeof parsed.at === "number" ? parsed.at : Date.now(),
      uid: typeof parsed.uid === "string" && parsed.uid ? parsed.uid : undefined,
      emailVerified:
        typeof parsed.emailVerified === "boolean" ? parsed.emailVerified : undefined,
    };
  } catch {
    return null;
  }
}

export function getSession(): SessionInfo | null {
  if (typeof window === "undefined") return null;
  return parseSession(window.localStorage.getItem(SESSION_KEY));
}

export function isSignedIn(): boolean {
  return getSession() !== null;
}

function notify(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function setSignedIn(
  email: string,
  name?: string,
  options: { uid?: string; emailVerified?: boolean } = {}
): void {
  if (typeof window === "undefined") return;
  const session: SessionInfo = {
    email: email.trim().toLowerCase(),
    name: name?.trim() || undefined,
    at: Date.now(),
    uid: options.uid?.trim() || undefined,
    emailVerified: options.emailVerified,
  };
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  notify();
}

/** Update only the cached verification flag after the provider re-checks it. */
export function setSessionEmailVerified(emailVerified: boolean): void {
  if (typeof window === "undefined") return;
  const current = getSession();
  if (!current) return;
  window.localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...current, emailVerified })
  );
  notify();
}

/** Update the display name on the existing device session. */
export function updateSessionName(name: string): SessionInfo | null {
  if (typeof window === "undefined") return null;
  const current = getSession();
  if (!current) return null;
  const next: SessionInfo = {
    ...current,
    name: name.trim() || undefined,
  };
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  notify();
  return next;
}

/** Clear only the local mirror. Used by the Supabase auth-state listener. */
export function clearLocalSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  notify();
}

export function signOut(): void {
  clearLocalSession();

  // Cached reports belong to the account that saved them. Clearing the local
  // copy on sign-out keeps a shared browser from showing one user's audits to
  // the next; the cloud copy stays and is restored on the next sign-in.
  if (isFirebaseConfigured()) {
    clearSavedReports();
    resetReportOwner();
  }

  // If a hosted provider is configured, also clear its session. Fire-and-forget
  // so existing sync call sites keep working.
  void (async () => {
    if (typeof window === "undefined") return;

    if (process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_APP_ID) {
      try {
        const [{ auth }, { signOut: firebaseSignOut }] = await Promise.all([
          import("@/lib/firebase"),
          import("firebase/auth"),
        ]);
        await firebaseSignOut(auth);
      } catch {
        // Local session is already cleared; nothing else to do.
      }
      return;
    }

    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !key) return;
      const { supabase } = await import("@/lib/supabase");
      await supabase.auth.signOut();
    } catch {
      // Local session is already cleared; nothing else to do.
    }
  })();
}

/** Subscribe to same-tab and cross-tab session changes. */
export function subscribeSession(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener(SESSION_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(SESSION_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** Raw snapshot for useSyncExternalStore — never reads during SSR. */
export function getSessionSnapshot(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(SESSION_KEY) ?? "";
}
