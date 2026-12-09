"use client";

import { useEffect, useState } from "react";
import { authProviderName, checkAuthBackend, isAuthConfigured } from "@/lib/auth/provider";

export interface AuthMode {
  checking: boolean;
  real: boolean;
  provider: "Firebase" | "Supabase" | null;
}

/**
 * Resolves whether the configured auth backend is actually reachable. Firebase
 * is trusted as soon as its public config exists; the Supabase fallback is
 * health-checked first so a dead host never starts a broken redirect. Without a
 * usable backend we fall back to the clearly-labelled device session instead of
 * showing a fake "Secured by ..." badge.
 */
export function useAuthMode(): AuthMode {
  const configured = isAuthConfigured();
  const provider = authProviderName();
  const [mode, setMode] = useState<AuthMode>({
    checking: provider === "Supabase",
    real: Boolean(provider),
    provider,
  });

  useEffect(() => {
    if (!configured || provider !== "Supabase") return;

    let active = true;
    void checkAuthBackend().then((ok) => {
      if (active) setMode({ checking: false, real: ok, provider });
    });

    return () => {
      active = false;
    };
  }, [configured, provider]);

  return mode;
}
