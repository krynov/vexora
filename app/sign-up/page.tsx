"use client";

import { Suspense, useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, User, Eye, EyeOff, ArrowRight, Loader2, ShieldCheck } from "lucide-react";
import { setSignedIn, signOut } from "@/lib/auth/session";
import {
  AUTH_CODE_EMAIL_IN_USE,
  signUpWithEmailPassword,
  startSocialSignIn,
} from "@/lib/auth/provider";
import { useAuthMode } from "@/lib/auth/use-auth-mode";
import { safeNextPath } from "@/lib/safe-redirect";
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
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

function SignUpForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { status: sessionStatus, session } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [socialNotice, setSocialNotice] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  // Filled when the provider says this email is already registered, so we can
  // hand the person a one-click path to sign in (with their email prefilled).
  const [existingEmail, setExistingEmail] = useState("");
  const { checking: authChecking, real: realAuth, provider: authProvider } = useAuthMode();

  async function handleSocialClick(provider: "google" | "github") {
    setError("");
    setExistingEmail("");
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
    setExistingEmail("");
    setSocialNotice("");

    if (authChecking) {
      setError("Still checking the sign-in service. Try again in a second.");
      return;
    }

    if (!name || !email || !password) {
      setError("Fill in your name, email, and password to continue.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      let needsVerification = false;

      if (realAuth) {
        const result = await signUpWithEmailPassword(name.trim(), email.trim(), password);
        if (!result.ok) {
          setError(result.message);
          if (result.code === AUTH_CODE_EMAIL_IN_USE) setExistingEmail(email.trim());
          return;
        }
        if ("needsConfirmation" in result) {
          setPendingEmail(result.email);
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
        setSignedIn(email, name);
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
      setError("Couldn't create your account. Try again in a moment.");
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
        <div className="mb-8 text-center">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <Logo />
            <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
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
                    setName("");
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

          <h1 className="text-xl font-semibold text-white">Create your account</h1>
          <p className="mt-1.5 text-sm text-[#8B93A7]">
            Start scanning sites in under a minute.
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

          {pendingEmail && (
            <div className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.08] p-4">
              <p className="text-sm font-semibold text-emerald-300">Check your inbox</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                We sent a confirmation link to <span className="font-medium">{pendingEmail}</span>.
                Open it, then come back and sign in.
              </p>
              <Link
                href="/sign-in"
                className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                Go to sign in
                <ArrowRight size={13} />
              </Link>
            </div>
          )}

          {existingEmail && (
            <div className="mt-4 rounded-lg border border-amber-400/25 bg-amber-400/[0.08] p-4">
              <p className="text-sm font-semibold text-amber-200">
                This email already has an account
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Sign in with <span className="font-medium text-white">{existingEmail}</span> below.
                If you originally used Google or GitHub, use those buttons instead — or reset a
                password to add email sign-in.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href={`/sign-in?email=${encodeURIComponent(existingEmail)}${
                    params.get("next")
                      ? `&next=${encodeURIComponent(safeNextPath(params.get("next")))}`
                      : ""
                  }${
                    params.get("url")
                      ? `&url=${encodeURIComponent(params.get("url")!)}`
                      : ""
                  }`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0A0E14] hover:bg-amber-300"
                >
                  Sign in with this email
                  <ArrowRight size={13} />
                </Link>
                <Link
                  href={`/forgot-password?email=${encodeURIComponent(existingEmail)}`}
                  className="rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5 hover:text-white"
                >
                  Set / reset password
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-5">
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-[#C6CAD6]">
                Name
              </label>
              <div className="relative">
                <User
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8B93A7]"
                />
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full rounded-md border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-[#8B93A7] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                />
              </div>
            </div>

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
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#C6CAD6]">
                Password
              </label>
              <div className="relative">
                <Lock
                  size={17}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8B93A7]"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-md border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-11 text-sm text-white placeholder:text-[#8B93A7] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1.5 text-[#8B93A7] transition-colors hover:text-[#C6CAD6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded-sm"
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {error && !existingEmail && (
              <p role="alert" className="text-sm text-rose-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || authChecking}
              className="ux-press mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
            >
              {authChecking ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Checking service
                </>
              ) : loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Creating account
                </>
              ) : (
                <>
                  Create account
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
              className="ux-press inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-[#C6CAD6] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
            >
              <GoogleIcon />
              Google
            </button>
            <button
              type="button"
              onClick={() => handleSocialClick("github")}
              className="ux-press inline-flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-[#C6CAD6] hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
            >
              <GithubIcon className="h-4 w-4 fill-current" />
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
          Already have an account?{" "}
          <Link href="/sign-in" className="font-medium text-amber-400 hover:text-amber-300">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpForm />
    </Suspense>
  );
}

function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M4 6 L16 26 L28 6"
        fill="none"
        stroke="url(#vexora-mark-signup)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11 6 L16 14.5 L21 6"
        fill="none"
        stroke="currentColor"
        className="text-amber-400/40"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="vexora-mark-signup" x1="4" y1="6" x2="28" y2="26">
          <stop offset="0" stopColor="#F0B429" />
          <stop offset="1" stopColor="#F0B429" stopOpacity="0.55" />
        </linearGradient>
      </defs>
    </svg>
  );
}