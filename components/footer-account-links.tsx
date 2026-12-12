"use client";

import Link from "next/link";
import { Settings, ScanLine, LogOut, UserRound, LogIn, UserPlus } from "lucide-react";
import { useSession } from "@/components/use-session";
import { signOut } from "@/lib/auth/session";

const rowClass =
  "ux-link-row group inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-400 hover:bg-white/[0.04] hover:text-white";
const iconClass = "ux-link-icon shrink-0 text-slate-500";

/**
 * Footer account column. Keeps in sync with the nav so a signed-in visitor
 * never sees "Sign in" / "Create account" in the footer.
 */
export function FooterAccountLinks() {
  const { status, session } = useSession();

  if (status === "loading") {
    return (
      <ul className="mt-4 space-y-2.5" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <li key={index} className="ux-shimmer h-[18px] w-24 rounded bg-white/[0.05]" />
        ))}
      </ul>
    );
  }

  if (session) {
    return (
      <>
        <p className="mt-4 truncate text-sm text-slate-400">
          Signed in as <span className="text-slate-300">{session.email}</span>
        </p>
        <ul className="mt-3 space-y-1">
          <li>
            <Link href="/settings" className={rowClass}>
              <Settings size={14} className={iconClass} />
              Account settings
            </Link>
          </li>
          <li>
            <Link href="/#audit" className={rowClass}>
              <ScanLine size={14} className={iconClass} />
              Run an audit
            </Link>
          </li>
          <li>
            <button type="button" onClick={signOut} className={`${rowClass} w-full cursor-pointer text-left`}>
              <LogOut size={14} className={iconClass} />
              Sign out
            </button>
          </li>
        </ul>
      </>
    );
  }

  return (
    <ul className="mt-4 space-y-1">
      <li>
        <Link href="/sign-in" className={rowClass}>
          <LogIn size={14} className={iconClass} />
          Sign in
        </Link>
      </li>
      <li>
        <Link href="/sign-up" className={rowClass}>
          <UserPlus size={14} className={iconClass} />
          Create account
        </Link>
      </li>
      <li>
        <Link href="/#audit" className={rowClass}>
          <UserRound size={14} className={iconClass} />
          Run an audit
        </Link>
      </li>
    </ul>
  );
}