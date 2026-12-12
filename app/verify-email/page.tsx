"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, MailCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { useSession } from "@/components/use-session";
import { refreshVerifiedIdentity } from "@/lib/auth/client-token";
import { resendVerificationEmail } from "@/lib/auth/provider";
import { setSignedIn } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/safe-redirect";

function VerifyEmailContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { status, session } = useSession();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [message, setMessage] = useState("");

  const next = safeNextPath(params.get("next"));
  const targetUrl = params.get("url");
  const destination =
    next === "/audit" && targetUrl ? `/audit?url=${encodeURIComponent(targetUrl)}` : next;

  useEffect(() => {
    if (status !== "ready") return;
    if (!session) {
      router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
      return;
    }
    if (session.emailVerified === true) router.replace(destination);
  }, [status, session, router, next, destination]);

  async function handleCheck() {
    setChecking(true);
    setMessage("");
    const identity = await refreshVerifiedIdentity();
    if (!identity) {
      setMessage(
        "Couldn't read your verification state. Make sure you're signed in, then try again."
      );
      setChecking(false);
      return;
    }

    setSignedIn(identity.email, identity.name, {
      uid: identity.uid,
      emailVerified: identity.emailVerified,
    });

    if (identity.emailVerified) {
      router.replace(destination);
      return;
    }

    setMessage("Not verified yet. Open the link in your inbox, then check again.");
    setChecking(false);
  }

  async function handleResend() {
    setResending(true);
    setMessage("");
    const result = await resendVerificationEmail();
    setMessage(
      result.ok
        ? "Verification email sent. Check your inbox and spam folder."
        : result.message
    );
    setResending(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 py-12 text-[#E7E9EE] sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(ellipse_at_top,_rgba(240,180,41,0.08),_transparent_65%)]"
      />

      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#8B93A7] transition-colors hover:text-white"
          >
            <ArrowLeft size={14} />
            Home
          </Link>
        </div>

        <div className="ux-enter rounded-xl border border-white/10 bg-white/[0.03] p-7 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/10 text-amber-400">
            <MailCheck size={24} />
          </span>

          <h1 className="mt-5 text-xl font-semibold text-white">Verify your email</h1>
          <p className="mt-2 text-sm leading-relaxed text-[#8B93A7]">
            Audits are available only to accounts with a verified email address. We sent a
            confirmation link to{" "}
            <span className="font-medium text-slate-200">{session?.email ?? "your inbox"}</span>.
            Open it, then check below.
          </p>

          <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.02] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Free plan quota
            </p>
            <p className="mt-1.5 text-sm text-slate-300">
              5 audits per verified account, every rolling 24 hours. The count is enforced on
              the server and persists across devices.
            </p>
          </div>

          {message && (
            <p role="status" className="mt-4 text-sm text-amber-200/90">
              {message}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={handleCheck}
              disabled={checking}
              className="ux-press inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checking ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Checking
                </>
              ) : (
                <>
                  I&apos;ve verified my email
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {resending ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              {resending ? "Sending" : "Resend verification email"}
            </button>
          </div>

          <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#8B93A7]">
            <ShieldCheck size={13} />
            The API re-checks verification on every audit request.
          </p>
        </div>

        <p className="mt-5 text-center text-sm text-[#8B93A7]">
          Wrong account?{" "}
          <Link href="/sign-in" className="font-medium text-amber-400 hover:text-amber-300">
            Sign in with another email
          </Link>
        </p>
      </div>
    </main>
  );
}

function VerifyLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 sm:px-6">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="h-8 w-8" />
        <span
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-amber-400"
          role="status"
          aria-label="Loading"
        />
      </div>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyLoading />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
