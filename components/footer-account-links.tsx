"use client";

import Link from "next/link";
import { useSession } from "@/components/use-session";
import { signOut } from "@/lib/auth/session";

const linkClass = "text-sm text-slate-400 transition-colors hover:text-white";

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
          <li key={index} className="h-[18px] w-24 animate-pulse rounded bg-white/[0.05]" />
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
        <ul className="mt-3 space-y-2.5">
          <li>
            <Link href="/settings" className={linkClass}>
              Account settings
            </Link>
          </li>
          <li>
            <Link href="/#audit" className={linkClass}>
              Run an audit
            </Link>
          </li>
          <li>
            <button type="button" onClick={signOut} className={`${linkClass} cursor-pointer text-left`}>
              Sign out
            </button>
          </li>
        </ul>
      </>
    );
  }

  return (
    <ul className="mt-4 space-y-2.5">
      <li>
        <Link href="/sign-in" className={linkClass}>
          Sign in
        </Link>
      </li>
      <li>
        <Link href="/sign-up" className={linkClass}>
          Create account
        </Link>
      </li>
      <li>
        <Link href="/#audit" className={linkClass}>
          Run an audit
        </Link>
      </li>
    </ul>
  );
}
