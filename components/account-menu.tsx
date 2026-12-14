"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bookmark, ChevronDown, LayoutDashboard, LogOut, Radar, Settings, UserRound } from "lucide-react";
import { signOut, type SessionInfo } from "@/lib/auth/session";
import { useAuthMode } from "@/lib/auth/use-auth-mode";

function initials(session: SessionInfo): string {
  const source = session.name?.trim() || session.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? "V") + (parts[1]?.[0] ?? "");
  return letters.toUpperCase().slice(0, 2);
}

function displayName(session: SessionInfo): string {
  if (session.name?.trim()) return session.name.trim();
  return session.email.split("@")[0] ?? session.email;
}

/**
 * Signed-in account chip + dropdown. Rendered only when a session exists;
 * the nav handles the signed-out state.
 */
export function AccountMenu({ session }: { session: SessionInfo }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { real: realAuth } = useAuthMode();

  useEffect(() => {
    if (!open) return;

    function handlePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function handleSignOut() {
    signOut();
    setOpen(false);
    if (pathname.startsWith("/audit")) router.push("/");
  }

  const name = displayName(session);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${session.email}`}
        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-1 pr-2.5 text-sm text-slate-200 transition-colors hover:border-white/20 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-400/15 text-[11px] font-bold text-amber-300 ring-1 ring-inset ring-amber-400/30">
          {initials(session)}
        </span>
        <span className="hidden max-w-[8.5rem] truncate text-sm font-medium sm:inline">
          {name}
        </span>
        <ChevronDown
          size={14}
          className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#0B0F17] shadow-2xl shadow-black/60"
        >
          <div className="border-b border-white/10 px-4 py-3">
            <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-white">
              <UserRound size={14} className="text-amber-400" />
              {name}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-400">{session.email}</p>
            {session.emailVerified === false && (
              <Link
                href="/verify-email"
                onClick={() => setOpen(false)}
                className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-400/15"
              >
                Verify email to unlock audits
              </Link>
            )}
            {session.emailVerified === false && (
              <p className="mt-2 text-xs text-amber-300">
                Audits are disabled until you verify your email. Saved reports remain in this browser.
              </p>
            )}
          </div>

          <div className="p-1.5">
            <Link
              href="/#audit"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <Radar size={15} className="text-slate-400" />
              Run a new audit
            </Link>
            <Link
              href="/dashboard"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <LayoutDashboard size={15} className="text-slate-400" />
              Dashboard
            </Link>
            <Link
              href="/reports"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <Bookmark size={15} className="text-slate-400" />
              Saved reports
            </Link>
            <Link
              href="/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <Settings size={15} className="text-slate-400" />
              Settings
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              <LogOut size={15} className="text-slate-400" />
              Sign out
            </button>
          </div>

          <p className="border-t border-white/10 px-4 py-2 text-[11px] leading-relaxed text-slate-500">
            {realAuth
              ? "Signed in via a hosted auth provider."
              : "Device session — stored in this browser only."}
          </p>
        </div>
      )}
    </div>
  );
}