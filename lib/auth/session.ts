// Lightweight client-side session for the preview build.
//
// This keeps the "sign in before you can audit" flow working end to end
// without a backend. It is NOT a security boundary — it only decides what
// the UI shows. A real provider (Supabase Auth, NextAuth, Clerk) should
// replace this before customer data is stored.

export const SESSION_KEY = "vexora_session";
export const SESSION_EVENT = "vexora:session";

export interface SessionInfo {
  email: string;
  name?: string;
  at: number;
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

export function setSignedIn(email: string, name?: string): void {
  if (typeof window === "undefined") return;
  const session: SessionInfo = {
    email: email.trim().toLowerCase(),
    name: name?.trim() || undefined,
    at: Date.now(),
  };
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  notify();
}

export function signOut(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
  notify();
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
