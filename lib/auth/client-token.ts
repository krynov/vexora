"use client";

import { isFirebaseConfigured } from "@/lib/auth/provider";

/**
 * Browser helpers for the token the audit API verifies.
 *
 * The local session mirror is only a UI hint; every audit request carries the
 * provider's signed ID token, and the server re-checks it (signature, audience,
 * expiry and email_verified). There is no way to unlock audits by editing
 * localStorage.
 */

export interface VerifiedIdentity {
  uid: string;
  email: string;
  name?: string;
  emailVerified: boolean;
}

export async function getAuthToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined" || !isFirebaseConfigured()) return null;
  try {
    const { auth } = await import("@/lib/firebase");
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const token = await getAuthToken(forceRefresh);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Re-read the provider's current user so a freshly clicked verification link is
 * picked up without a full reload. Returns null when hosted auth is unavailable.
 */
export async function refreshVerifiedIdentity(): Promise<VerifiedIdentity | null> {
  if (typeof window === "undefined" || !isFirebaseConfigured()) return null;
  try {
    const { auth } = await import("@/lib/firebase");
    const user = auth.currentUser;
    if (!user) return null;
    await user.reload();
    const current = auth.currentUser;
    if (!current?.email) return null;
    return {
      uid: current.uid,
      email: current.email,
      name: current.displayName ?? undefined,
      emailVerified: current.emailVerified,
    };
  } catch {
    return null;
  }
}
