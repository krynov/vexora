"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, Mail, MessageSquare } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { sendPasswordResetEmail } from "@/lib/auth/provider";
import { useAuthMode } from "@/lib/auth/use-auth-mode";

function ForgotPasswordForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(() => params.get("email")?.trim() ?? "");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const { checking: authChecking, real: realAuth } = useAuthMode();

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (authChecking) {
      setError("Still checking the sign-in service. Try again in a second.");
      return;
    }
    const trimmed = email.trim();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      if (realAuth) {
        const result = await sendPasswordResetEmail(trimmed);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setSent(true);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 400));
        setSubmitted(true);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 py-12 text-[#E7E9EE] sm:px-6">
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
            href="/sign-in"
            className="inline-flex items-center gap-1.5 text-xs text-[#8B93A7] transition-colors hover:text-white"
          >
            <ArrowLeft size={14} />
            Sign in
          </Link>
        </div>

        <div className="ux-enter rounded-xl border border-white/10 bg-white/[0.03] p-7 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          <h1 className="text-xl font-semibold text-white">Reset your password</h1>
          <p className="mt-1.5 text-sm text-[#8B93A7]">
            Enter the email on your account and we&apos;ll help you get back in.
          </p>

          {sent ? (
            <div className="mt-6 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.07] p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                <MessageSquare size={16} />
                Reset email sent
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[#C6CAD6]">
                If an account exists for <span className="text-white">{email.trim()}</span>, a
                password reset link is on its way. Check your inbox and spam folder.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#8B93A7]">
                Signed up with Google or GitHub? Open the reset link to set a password, then sign
                in with that email and password. You can always use the Google/GitHub buttons
                instead.
              </p>
              <Link
                href="/sign-in"
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
              >
                Back to sign in
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : submitted ? (
            <div className="mt-6 rounded-lg border border-amber-400/20 bg-amber-400/5 p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-amber-300">
                <MessageSquare size={16} />
                Email delivery is off for now
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[#C6CAD6]">
                This preview deployment doesn&apos;t send reset emails. Because accounts stay in
                this browser, the fastest fix is to create a fresh account with{" "}
                <span className="text-white">{email.trim()}</span> — or contact support.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  href="/sign-up"
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
                >
                  Create account
                  <ArrowRight size={15} />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                >
                  Contact support
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-5">
              {error && <p className="text-sm text-rose-300">{error}</p>}
              {authChecking && (
                <p className="flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-slate-400">
                  <Loader2 size={13} className="animate-spin" />
                  Checking the sign-in service…
                </p>
              )}
              {!authChecking && !realAuth && (
                <p className="rounded-md border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
                  Preview mode: accounts stay in this browser, so there is no stored password to
                  reset. You can create a fresh account in seconds.
                </p>
              )}
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#C6CAD6]">
                  Email
                </label>
                <div className="relative">
                  <Mail
                    size={17}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8B93A7]"
                  />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-md border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-[#8B93A7] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || authChecking}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {authChecking ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Checking service
                  </>
                ) : loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Checking
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-[#8B93A7]">
          Remembered it?{" "}
          <Link href="/sign-in" className="font-medium text-amber-400 hover:text-amber-300">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
