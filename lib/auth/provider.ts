import type { User } from "@supabase/supabase-js";

// Real accounts activate automatically when Supabase env vars are present at
// build time. Without them the app keeps its clearly-labelled device-local
// preview session instead of pretending to be a backend.

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

/**
 * A configured URL is not the same as a working backend. A previously deployed
 * Supabase URL no longer resolved, so social sign-in sent people to a dead host.
 * Probe the public health endpoint once per page load and fall back to the
 * clearly-labelled device session instead of starting a broken redirect.
 */
let backendHealth: Promise<boolean> | null = null;

export function checkAuthBackend(): Promise<boolean> {
  if (!isSupabaseConfigured()) return Promise.resolve(false);
  if (backendHealth) return backendHealth;

  backendHealth = (async () => {
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(`${base}/auth/v1/health`, {
        cache: "no-store",
        signal: controller.signal,
        headers: key ? { apikey: key, Authorization: `Bearer ${key}` } : undefined,
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  })();

  return backendHealth;
}

export type AuthResult =
  | { ok: true; email: string; name?: string }
  | { ok: false; message: string };

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) return "Incorrect email or password.";
  if (lower.includes("email not confirmed"))
    return "Confirm your email first — check your inbox for the link.";
  if (lower.includes("user already registered")) return "That email already has an account. Sign in instead.";
  if (lower.includes("password should be at least")) return "Use a password with at least 8 characters.";
  return message;
}

function fromUser(user: User, fallbackEmail: string): AuthResult {
  const name = typeof user.user_metadata?.name === "string" ? user.user_metadata.name : undefined;
  return { ok: true, email: user.email ?? fallbackEmail, name };
}

export async function startSocialSignIn(
  provider: "google" | "github",
  next: string
): Promise<{ started: boolean; message?: string }> {
  if (!isSupabaseConfigured()) {
    return {
      started: false,
      message: `${provider === "google" ? "Google" : "GitHub"} sign-in turns on once an auth provider is connected. Email sign-in works now.`,
    };
  }

  if (!(await checkAuthBackend())) {
    return {
      started: false,
      message:
        "The sign-in service is unreachable right now. Use email sign-in in preview mode below, or try again later.",
    };
  }

  try {
    const { supabase } = await import("@/lib/supabase");
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) return { started: false, message: friendlyAuthError(error.message) };
    return { started: true };
  } catch {
    return { started: false, message: "Couldn't reach the sign-in provider. Try again in a moment." };
  }
}

export async function sendPasswordResetEmail(email: string): Promise<AuthResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Automated password reset isn't configured on this deployment yet.",
    };
  }
  if (!(await checkAuthBackend())) {
    return {
      ok: false,
      message:
        "The sign-in service is unreachable right now, so reset emails can't be sent. Use the contact page and we'll help you get back in.",
    };
  }
  try {
    const { supabase } = await import("@/lib/supabase");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/sign-in")}`,
    });
    if (error) return { ok: false, message: friendlyAuthError(error.message) };
    return { ok: true, email };
  } catch {
    return { ok: false, message: "Couldn't send the reset email. Try again in a moment." };
  }
}

export async function signInWithEmailPassword(email: string, password: string): Promise<AuthResult> {
  try {
    const { supabase } = await import("@/lib/supabase");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, message: friendlyAuthError(error.message) };
    if (!data.user) return { ok: false, message: "Sign-in failed. Try again." };
    return fromUser(data.user, email);
  } catch {
    return { ok: false, message: "Couldn't reach the auth service. Try again in a moment." };
  }
}

export async function signUpWithEmailPassword(
  name: string,
  email: string,
  password: string
): Promise<AuthResult | { ok: true; needsConfirmation: true; email: string; name?: string }> {
  try {
    const { supabase } = await import("@/lib/supabase");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });
    if (error) return { ok: false, message: friendlyAuthError(error.message) };
    if (!data.session) {
      return {
        ok: true,
        needsConfirmation: true,
        email: data.user?.email ?? email,
        name,
      };
    }
    if (!data.user) return { ok: false, message: "Couldn't create the account. Try again." };
    return fromUser(data.user, email);
  } catch {
    return { ok: false, message: "Couldn't reach the auth service. Try again in a moment." };
  }
}
