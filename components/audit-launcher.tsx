"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, Loader2, Lock } from "lucide-react";
import { useSession } from "@/components/use-session";
import { useLiquidGlass } from "@/components/liquid-glass";
import { useAuthMode } from "@/lib/auth/use-auth-mode";

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function AuditLauncher({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const { status: sessionStatus, session } = useSession();
  const { real: realAuth } = useAuthMode();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const formRef = useLiquidGlass<HTMLFormElement>();
  const buttonRef = useLiquidGlass<HTMLButtonElement>();

  const needsSignIn = sessionStatus === "ready" && !session;
  const needsVerification = Boolean(session && session.emailVerified === false);
  // A device-only preview session has no signed token, so the API cannot verify
  // it. Don't start a scan that is guaranteed to be rejected.
  const needsHostedAuth =
    sessionStatus === "ready" && Boolean(session) && !realAuth;
  const gated =
    sessionStatus === "loading" ||
    needsSignIn ||
    needsVerification ||
    needsHostedAuth;

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (gated || !url.trim()) return;

    const target = normalizeUrl(url);
    if (!/^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(target)) return;

    setLoading(true);
    router.push(`/audit?url=${encodeURIComponent(target)}`);
  }

  return (
    <div className={compact ? "w-full" : "w-full max-w-xl"}>
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="lg-surface flex flex-col gap-2 rounded-2xl p-2 transition focus-within:ring-2 focus-within:ring-amber-400/15 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Globe
            size={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="yourwebsite.com"
            aria-label="Website URL to audit"
            className="w-full rounded-xl bg-transparent py-3 pl-10 pr-3 text-sm text-white placeholder:text-slate-400 outline-none"
          />
        </div>
        <button
          ref={buttonRef}
          type="submit"
          disabled={loading || sessionStatus === "loading"}
          aria-disabled={gated || undefined}
          title={
            needsSignIn
              ? "Sign in before running an audit"
              : needsVerification
                ? "Verify your email before running an audit"
                : needsHostedAuth
                  ? "Audits need hosted sign-in, which isn't configured here"
                  : undefined
          }
          className={`ux-press lg-surface lg-surface--solid group inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-colors disabled:opacity-60 ${
            gated
              ? "cursor-not-allowed bg-white/[0.08] text-slate-300 hover:bg-white/[0.08]"
              : "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
          }`}
        >
          {loading || sessionStatus === "loading" ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              {sessionStatus === "loading" ? "Checking" : "Starting"}
            </>
          ) : needsSignIn ? (
            <>
              <Lock size={15} />
              Sign in to run
            </>
          ) : needsVerification ? (
            <>
              <Lock size={15} />
              Verify to run
            </>
          ) : needsHostedAuth ? (
            <>
              <Lock size={15} />
              Sign-in unavailable
            </>
          ) : (
            <>
              Run free audit
              <ArrowRight size={16} className="ux-arrow" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
