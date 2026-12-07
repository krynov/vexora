// Lightweight client-side session for the preview build.
//
// This keeps the "sign in before you can audit" flow working end to end
// without a backend. It is NOT a security boundary — it only decides what
// the UI shows. A real provider (Supabase Auth, NextAuth, Clerk) should
// replace this before customer data is stored.

const SESSION_KEY = "vexora_session";

export interface SessionInfo {
  email: string;
  name?: string;
  at: number;
}

export function getSession(): SessionInfo | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionInfo>;
    if (typeof parsed?.email !== "string" || !parsed.email) return null;
    return {
      email: parsed.email,
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      at: typeof parsed.at === "number" ? parsed.at : Date.now(),
    };
  } catch {
    return null;
  }
}

export function isSignedIn(): boolean {
  return getSession() !== null;
}

export function setSignedIn(email: string, name?: string): void {
  if (typeof window === "undefined") return;
  const session: SessionInfo = {
    email: email.trim().toLowerCase(),
    name: name?.trim() || undefined,
    at: Date.now(),
  };
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function signOut(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}
