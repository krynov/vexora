"use client";

import { useEffect } from "react";
import { clearLocalSession, setSignedIn } from "@/lib/auth/session";
import { checkAuthBackend, isFirebaseConfigured } from "@/lib/auth/provider";
import { resetReportOwner, syncReportsForUser } from "@/lib/report/cloud";
import { clearSavedReports } from "@/lib/report/store";

/**
 * Keeps the local UI session in sync with the hosted auth provider. Firebase is
 * the primary provider; Supabase remains a health-checked fallback. Without a
 * usable backend the device-local session stays in charge.
 */
export function AuthSync() {
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    void (async () => {
      if (isFirebaseConfigured()) {
        try {
          const [{ auth }, { onAuthStateChanged }] = await Promise.all([
            import("@/lib/firebase"),
            import("firebase/auth"),
          ]);

          if (!active) return;

          let syncedUid: string | null = null;
          unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user?.email) {
              setSignedIn(user.email, user.displayName ?? undefined, {
                uid: user.uid,
                emailVerified: user.emailVerified,
              });
              if (syncedUid !== user.uid) {
                syncedUid = user.uid;
                void syncReportsForUser();
              }
            } else {
              syncedUid = null;
              // Signed out or the Firebase session expired. The browser cache
              // belongs to that account, so don't leave it visible to the next
              // person using this device; the cloud copy returns on sign-in.
              clearLocalSession();
              clearSavedReports();
              resetReportOwner();
            }
          });
        } catch {
          // Auth sync is best-effort; the page still renders.
        }
        return;
      }

      try {
        if (!(await checkAuthBackend())) return;
        const { supabase } = await import("@/lib/supabase");

        const { data } = await supabase.auth.getSession();
        const user = data.session?.user;
        if (user?.email) {
          const name =
            typeof user.user_metadata?.name === "string" ? user.user_metadata.name : undefined;
          setSignedIn(user.email, name, {
            uid: user.id,
            emailVerified: Boolean(user.email_confirmed_at ?? user.confirmed_at),
          });
        }

        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
          const nextUser = session?.user;
          if (nextUser?.email) {
            const name =
              typeof nextUser.user_metadata?.name === "string"
                ? (nextUser.user_metadata.name as string)
                : undefined;
            setSignedIn(nextUser.email, name, {
              uid: nextUser.id,
              emailVerified: Boolean(
                nextUser.email_confirmed_at ?? nextUser.confirmed_at
              ),
            });
          } else {
            clearLocalSession();
          }
        });

        unsubscribe = () => listener.subscription.unsubscribe();
      } catch {
        // Auth sync is best-effort; the local preview session still works.
      }
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return null;
}
