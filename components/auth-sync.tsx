"use client";

import { useEffect } from "react";
import { clearLocalSession, setSignedIn } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/auth/provider";

/**
 * Keeps the local UI session in sync with Supabase Auth when real auth is
 * configured. In preview mode (no Supabase env vars) this does nothing.
 */
export function AuthSync() {
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let unsubscribe = () => {};

    void (async () => {
      try {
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
