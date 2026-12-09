"use client";

import { useEffect, useState } from "react";
import { checkAuthBackend, isSupabaseConfigured } from "@/lib/auth/provider";

export interface AuthMode {
  checking: boolean;
  real: boolean;
}

/**
 * Resolves whether the configured auth backend is actually reachable. While the
 * check runs the UI stays in its current mode; if the backend is dead we fall
 * back to the clearly-labelled device session instead of showing a fake
 * "Secured by ..." badge.
 */
export function useAuthMode(): AuthMode {
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<AuthMode>({ checking: configured, real: configured });

  useEffect(() => {
    if (!configured) return;

    let active = true;
    void checkAuthBackend().then((ok) => {
      if (active) setMode({ checking: false, real: ok });
    });

    return () => {
      active = false;
    };
  }, [configured]);

  return mode;
}
