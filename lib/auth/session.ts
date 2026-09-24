// This is a client-side placeholder so the "sign in before you can audit"
// flow works end to end right now. It is NOT real authentication — anyone
// can open devtools and set this key themselves. Before real users show up,
// replace this with a real provider (NextAuth, Clerk, Supabase Auth, etc.)
// that sets an HTTP-only session cookie, and check that cookie server-side
// in app/api/audit/route.ts (see the TODO there).

const SESSION_KEY = "vexora_session";

export interface SessionInfo {
  email: string;
  at: number;
}

export function getSession(): SessionInfo | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionInfo;
  } catch {
    return null;
  }
}

export function isSignedIn(): boolean {
  return getSession() !== null;
}

export function setSignedIn(email: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SESSION_KEY, JSON.stringify({ email, at: Date.now() }));
}

export function signOut(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SESSION_KEY);
}