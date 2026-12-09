"use client";

import { useEffect } from "react";
import { clearLocalSession, setSignedIn } from "@/lib/auth/session";
import { checkAuthBackend } from "@/lib/auth/provider";

/**
 * Keeps the local UI session in sync with the hosted auth provider. The
 * provider is health-checked first so a dead backend never starts a broken
 * listener; in that case the device-local session stays in charge.
 */
export function AuthSync() {
  useEffect(() => {
    let unsubscribe = () => {};

    void (async () => {
      try {
        if (!(await checkAuthBackend())) return;
        const { supabase } = await import("@/lib/supabase");

        const { data } = await supabase.auth.getSession();
        const user = data.session?.user;
        if (user?.email) {
          const name =
            typeof user.user_metadata?.name === "string" ? user.user_metadata.name : undefined;
          setSignedIn(user.email, name);
        }

        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
          const nextUser = session?.user;
          if (nextUser?.email) {
            const name =
              typeof nextUser.user_metadata?.name === "string"
                ? (nextUser.user_metadata.name as string)
                : undefined;
            setSignedIn(nextUser.email, name);
          } else {
            clearLocalSession();
          }
        });

        unsubscribe = () => listener.subscription.unsubscribe();
      } catch {
        // Auth sync is best-effort; the local preview session still works.
      }
    })();

    return () => unsubscribe();
  }, []);

  return null;
}
