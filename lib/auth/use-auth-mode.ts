"use client";

import { isFirebaseConfigured } from "@/lib/auth/provider";

export interface AuthMode {
  checking: boolean;
  real: boolean;
  provider: "Firebase" | null;
}

/**
 * Resolves whether Firebase Auth is configured. Firebase is trusted as soon as
 * its public config exists; it reports network/config problems on the sign-in
 * call itself. Without it the app falls back to the clearly-labelled device
 * session instead of showing a fake "Secured by ..." badge.
 */
export function useAuthMode(): AuthMode {
  const real = isFirebaseConfigured();
  return { checking: false, real, provider: real ? "Firebase" : null };
}
