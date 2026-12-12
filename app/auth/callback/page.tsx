"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { setSignedIn } from "@/lib/auth/session";
import { checkAuthBackend, isFirebaseConfigured } from "@/lib/auth/provider";
import { safeNextPath } from "@/lib/safe-redirect";
import { LogoMark } from "@/components/logo";

function CallbackContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function finish() {
      if (isFirebaseConfigured()) {
        try {
          const [{ auth }, { getRedirectResult }] = await Promise.all([
            import("@/lib/firebase"),
            import("firebase/auth"),
          ]);

          // Popup sign-in finishes on the sign-in page; this handles the
          // redirect fallback and any link that lands here.
          const result = await getRedirectResult(auth);
          const user = result?.user ?? auth.currentUser;

          if (user?.email) {
            setSignedIn(user.email, user.displayName ?? undefined, {
              uid: user.uid,
              emailVerified: user.emailVerified,
            });
            if (!cancelled) {
              const next = safeNextPath(params.get("next"));
              router.replace(user.emailVerified ? next : `/verify-email?next=${encodeURIComponent(next)}`);
            }
            return;
          }

          if (!cancelled) setError("That sign-in link expired or was cancelled. Please try again.");
        } catch {
          if (!cancelled) setError("Couldn't complete sign-in. Please try again.");
        }
        return;
      }

      if (!(await checkAuthBackend())) {
        if (!cancelled) setError("The sign-in service is unreachable right now. Use email sign-in instead.");
        return;
      }

      try {
        const { supabase } = await import("@/lib/supabase");

        // Supabase's client exchanges the OAuth code in the URL on load. Give
        // it a few beats before giving up.
        for (let attempt = 0; attempt < 12; attempt += 1) {
          const { data } = await supabase.auth.getSession();
          const user = data.session?.user;
          if (user) {
            const name =
              typeof user.user_metadata?.name === "string" ? user.user_metadata.name : undefined;
            const verified = Boolean(user.email_confirmed_at ?? user.confirmed_at);
            setSignedIn(user.email ?? "", name, { uid: user.id, emailVerified: verified });
            if (!cancelled) {
              const next = safeNextPath(params.get("next"));
              router.replace(verified ? next : `/verify-email?next=${encodeURIComponent(next)}`);
            }
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 250));
        }

        if (!cancelled) setError("That sign-in link expired or was cancelled. Please try again.");
      } catch {
        if (!cancelled) setError("Couldn't complete sign-in. Please try again.");
      }
    }

    finish();
    return () => {
      cancelled = true;
    };
  }, [params, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 py-12 text-[#E7E9EE]">
      <div className="w-full max-w-sm text-center">
        <div className="mb-6 flex justify-center">
          <LogoMark className="h-10 w-10" />
        </div>

        {error ? (
          <>
            <h1 className="text-lg font-semibold text-white">Sign-in didn&apos;t finish</h1>
            <p className="mt-2 text-sm text-slate-400">{error}</p>
            <Link
              href="/sign-in"
              className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
            >
              <ArrowLeft size={15} />
              Back to sign in
            </Link>
          </>
        ) : (
          <>
            <Loader2 size={22} className="mx-auto animate-spin text-amber-400" />
            <h1 className="mt-4 text-lg font-semibold text-white">Finishing sign-in…</h1>
            <p className="mt-2 text-sm text-slate-400">Hang tight for a second.</p>
          </>
        )}
      </div>
    </main>
  );
}

function CallbackLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 sm:px-6">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="h-10 w-10" />
        <span
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-amber-400"
          role="status"
          aria-label="Loading"
        />
      </div>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackLoading />}>
      <CallbackContent />
    </Suspense>
  );
}
