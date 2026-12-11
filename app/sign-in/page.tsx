"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { setSignedIn, signOut } from "@/lib/auth/session";
import {
  AUTH_CODE_INVALID_CREDENTIAL,
  signInWithEmailPassword,
  startSocialSignIn,
} from "@/lib/auth/provider";
import { useAuthMode } from "@/lib/auth/use-auth-mode";
import { safeNextPath } from "@/lib/safe-redirect";
import { LogoMark } from "@/components/logo";
import { useSession } from "@/components/use-session";

function GoogleIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M23.5 12.27c0-.82-.07-1.6-.2-2.36H12v4.47h6.47c-.28 1.5-1.13 2.78-2.4 3.64v3.02h3.89c2.28-2.1 3.54-5.2 3.54-8.77Z"
        fill="#4285F4"
      />
      <path
        d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.89-3.02c-1.08.73-2.46 1.15-4.06 1.15-3.12 0-5.77-2.1-6.71-4.93H1.28v3.11C3.26 21.3 7.31 24 12 24Z"
        fill="#34A853"
      />
      <path
        d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.59H1.28a12 12 0 0 0 0 10.82l4.01-3.11Z"
        fill="#FBBC05"
      />
      <path
        d="M12 4.77c1.76 0 3.34.61 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.28 6.59l4.01 3.11C6.23 6.87 8.88 4.77 12 4.77Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function GithubIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`fill-current ${className}`} aria-hidden="true">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { status: sessionStatus, session } = useSession();
  // Sign-up sends people here with their email prefilled after
  // auth/email-already-in-use, so they don't retype it.
  const [email, setEmail] = useState(() => params.get("email")?.trim() ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [socialNotice, setSocialNotice] = useState("");
  const resetNotice = params.get("reset") === "1";
  const { checking: authChecking, real: realAuth, provider: authProvider } = useAuthMode();

  async function handleSocialClick(provider: "google" | "github") {
    setError("");
    setErrorCode("");
    setSocialNotice("Opening secure sign-in…");
    const result = await startSocialSignIn(
      provider,
      `${safeNextPath(params.get("next"))}${
        params.get("url") ? `?url=${encodeURIComponent(params.get("url")!)}` : ""
      }`
    );
    if (!result.started) {
      setSocialNotice(result.message ?? "Single sign-on isn't available right now.");
      return;
    }
    if (result.email) {
      setSignedIn(result.email, result.name, {
        uid: result.uid,
        emailVerified: result.emailVerified,
      });
      const next = safeNextPath(params.get("next"));
      const targetUrl = params.get("url");
      if (result.emailVerified === false) {
        const query = new URLSearchParams({ next });
        if (targetUrl) query.set("url", targetUrl);
        router.push(`/verify-email?${query.toString()}`);
        return;
      }
      router.push(
        next === "/audit" && targetUrl ? `/audit?url=${encodeURIComponent(targetUrl)}` : next
      );
      return;
    }
    setSocialNotice("Redirecting to your provider…");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setErrorCode("");
    setSocialNotice("");

    if (authChecking) {
      setError("Still checking the sign-in service. Try again in a second.");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Enter your email and password to continue.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      let needsVerification = false;

      if (realAuth) {
        const result = await signInWithEmailPassword(trimmedEmail, password);
        if (!result.ok) {
          setError(result.message);
          setErrorCode(result.code ?? "");
          return;
        }
        setSignedIn(result.email, result.name, {
          uid: result.uid,
          emailVerified: result.emailVerified,
        });
        needsVerification = result.emailVerified === false;
      } else {
        // Preview build: session is stored on this device (see lib/auth/session.ts).
        await new Promise((resolve) => setTimeout(resolve, 400));
        setSignedIn(trimmedEmail);
      }

      const next = safeNextPath(params.get("next"));
      const targetUrl = params.get("url");
      if (needsVerification) {
        const query = new URLSearchParams({ next });
        if (targetUrl) query.set("url", targetUrl);
        router.push(`/verify-email?${query.toString()}`);
        return;
      }

      const destination =
        next === "/audit" && targetUrl ? `/audit?url=${encodeURIComponent(targetUrl)}` : next;
      router.push(destination);
    } catch {
      setError("Couldn't sign you in. Check your details and try again.");
    } finally {
      setLoading(false);
    }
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
          {sessionStatus === "ready" && session && (
            <div className="mb-6 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
              <p className="text-sm font-semibold text-emerald-300">You&apos;re already signed in</p>
              <p className="mt-0.5 truncate text-sm text-slate-300">{session.email}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href="/#audit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
                >
                  Run an audit
                  <ArrowRight size={13} />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    setEmail("");
                    setPassword("");
                  }}
                  className="rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                >
                  Use a different account
                </button>
              </div>
            </div>
          )}

          <h1 className="text-xl font-semibold text-white">Sign in</h1>
          <p className="mt-1.5 text-sm text-[#8B93A7]">
            Welcome back — enter your details to continue.
          </p>

          {authChecking && (
            <p className="mt-4 flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-slate-400">
              <Loader2 size={13} className="animate-spin" />
              Checking the sign-in service…
            </p>
          )}

          {!authChecking && !realAuth && (
            <p className="mt-4 rounded-md border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
              The hosted sign-in service is unavailable, so this page is using a device-local
              preview session. Audits need hosted Firebase sign-in and stay disabled in this
              preview build; saved reports remain in this browser.
            </p>
          )}

          {resetNotice && !error && (
            <p
              role="status"
              className="mt-4 rounded-md border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-emerald-200/90"
            >
              Password reset finished. Sign in below with your new password — Google/GitHub
              accounts can use this flow to add an email + password login too.
            </p>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-5">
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

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-[#C6CAD6]">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-[#8B93A7] transition-colors hover:text-amber-400"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8B93A7]"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-11 text-sm text-white placeholder:text-[#8B93A7] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1.5 text-[#8B93A7] transition-colors hover:text-[#C6CAD6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-rose-400/25 bg-rose-400/[0.06] p-3"
              >
                <p className="text-sm leading-relaxed text-rose-300">{error}</p>
                {errorCode === AUTH_CODE_INVALID_CREDENTIAL && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                    <Link
                      href={`/forgot-password?email=${encodeURIComponent(email.trim())}`}
                      className="font-semibold text-amber-300 underline-offset-2 hover:underline"
                    >
                      Reset password
                    </Link>
                    <span className="text-slate-400">
                      or pick Google/GitHub below if that&apos;s how you signed up.
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || authChecking}
              className="ux-press mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {authChecking ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Checking service
                </>
              ) : loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Signing in
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-xs text-[#8B93A7]">or continue with</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleSocialClick("google")}
              className="ux-press inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-[#C6CAD6] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <GoogleIcon className="h-4 w-4" />
              Google
            </button>
            <button
              type="button"
              onClick={() => handleSocialClick("github")}
              className="ux-press inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-[#C6CAD6] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <GithubIcon className="h-4 w-4" />
              GitHub
            </button>
          </div>

          {socialNotice && (
            <p role="status" className="mt-4 text-center text-xs text-[#8B93A7]">
              {socialNotice}
            </p>
          )}
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#8B93A7]">
          <ShieldCheck size={13} />
          {authChecking
            ? "Checking the sign-in service…"
            : realAuth && authProvider
              ? `Secured by ${authProvider} Auth.`
              : "Preview session — stored on this device only."}
        </p>

        <p className="mt-5 text-center text-sm text-[#8B93A7]">
          Don&apos;t have an account?{" "}
          <Link href="/sign-up" className="font-medium text-amber-400 hover:text-amber-300">
            Sign up
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  );
}
