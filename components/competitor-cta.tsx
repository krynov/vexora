"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Swords } from "lucide-react";
import { useSession } from "@/components/use-session";
import { useAuthMode } from "@/lib/auth/use-auth-mode";

/**
 * Competitor VS Battle entry point shown under the hero audit box.
 *
 * Verified signed-in accounts can run a competitor battle. Each battle uses
 * one scan from the account's daily allowance (Free 2, Standard 5, Pro 8).
 * Everyone else sees a disabled control that explains how to unlock it.
 */
export function CompetitorCta() {
  const { status, session } = useSession();
  const { real: realAuth } = useAuthMode();
  const [notice, setNotice] = useState("");

  const ready = status === "ready";
  const eligible = ready && Boolean(session) && realAuth && session?.emailVerified !== false;
  const needsSignIn = ready && !session;
  const isVerified = Boolean(session) && realAuth && session?.emailVerified !== false;

  if (eligible && isVerified) {
    return (
      <div className="mt-4 flex flex-col items-center gap-1.5">
        <Link
          href="/battle"
          className="ux-press inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/[0.08] px-4 py-2 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400/40 hover:bg-amber-400/[0.14]"
        >
          <Swords size={14} />
          Compare with competitor
          <ArrowRight size={13} />
        </Link>
        <p className="text-[11px] text-slate-500">
          Side-by-side VS report · uses 1 daily audit scan
        </p>
      </div>
    );
  }

  const lockedNotice = needsSignIn
    ? "Sign in to run competitor battles"
    : "Verify your email to run competitor battles";

  return (
    <div className="mt-4 flex flex-col items-center gap-1.5">
      <button
        type="button"
        aria-disabled="true"
        title={lockedNotice}
        onClick={() => setNotice(lockedNotice)}
        className="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-semibold text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
      >
        <ShieldCheck size={13} />
        Compare with competitor
      </button>

      {notice ? (
        <p role="status" aria-live="polite" className="max-w-sm text-center text-[11px] text-amber-200/85">
          {notice}{" "}
          <Link
            href={needsSignIn ? "/sign-in?next=%2Fbattle" : "/verify-email?next=%2Fbattle"}
            className="font-semibold text-amber-300 underline-offset-2 hover:underline"
          >
            {needsSignIn ? "Sign in" : "Verify email"}
          </Link>
        </p>
      ) : (
        <p className="text-[11px] text-slate-500">{lockedNotice}</p>
      )}
    </div>
  );
}
