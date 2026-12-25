"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { AccountMenu } from "@/components/account-menu";
import { useSession } from "@/components/use-session";
import { signOut } from "@/lib/auth/session";

const NAV_LINKS = [
  { label: "Features", href: "/features" },
  { label: "Methodology", href: "/methodology" },
  { label: "Sample report", href: "/sample-report" },
  { label: "Pricing", href: "/pricing" },
  { label: "What we check", href: "/what-we-check" },
  { label: "FAQ", href: "/faq" },
];

export function SiteNav() {
  const pathname = usePathname();
  const { status, session } = useSession();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The mobile drawer is a real overlay: close it when the route changes and
  // stop the page behind it from scrolling. Route changes reset during render
  // (the React-recommended pattern) instead of in an effect.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    menuRef.current?.querySelector<HTMLElement>("a, button")?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleLogoClick() {
    setOpen(false);
  }

  function handleSignOut() {
    signOut();
    setOpen(false);
  }

  return (
    <header
      className={`relative z-50 border-b transition-colors duration-300 rounded-2xl [text-shadow:0_1px_2px_rgba(7,9,14,0.65),0_0_14px_rgba(7,9,14,0.55)] ${
        scrolled || open
          ? "border-white/10 bg-[#07090e]/90 backdrop-blur-xl"
          : "border-transparent bg-transparent"
      }`}
    >
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8"
      >
        <Logo className="shrink-0" onClick={handleLogoClick} />

        <div className="hidden min-w-0 items-center gap-0.5 xl:flex">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium transition-colors 2xl:px-3 ${
                  active
                    ? "bg-white/[0.06] text-white"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          {status === "loading" && (
            <span
              aria-hidden="true"
              className="h-9 w-24 animate-pulse rounded-full bg-white/[0.04]"
            />
          )}

          {status === "ready" && !session && (
            <Link
              href="/sign-in"
              className="rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:text-white"
            >
              Sign in
            </Link>
          )}

          <Link
            href="/#audit"
            className="ux-press group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
          >
            Run free audit
            <ArrowRight size={15} className="ux-arrow" />
          </Link>

          {status === "ready" && session && <AccountMenu session={session} />}
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="inline-flex items-center justify-center rounded-md p-2 text-slate-300 hover:bg-white/5 xl:hidden"
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="fixed inset-x-0 top-16 bottom-0 z-30 bg-black/60 backdrop-blur-sm xl:hidden"
          />
          <div
            ref={menuRef}
            id="mobile-menu"
            aria-label="Mobile navigation"
            className="ux-pop fixed inset-x-0 top-16 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-t border-white/10 bg-[#07090e]/98 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 shadow-2xl shadow-black/60 backdrop-blur-xl xl:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => {
                const active = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`rounded-md px-3 py-2.5 text-sm font-medium ${
                      active ? "bg-white/[0.06] text-white" : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}

              <Link
                href="/reports"
                onClick={() => setOpen(false)}
                className={`rounded-md px-3 py-2.5 text-sm font-medium ${
                  pathname === "/reports"
                    ? "bg-white/[0.06] text-white"
                    : "text-slate-300 hover:bg-white/5"
                }`}
              >
                Saved reports
              </Link>

              <div className="my-2 h-px bg-white/10" />

              {status === "ready" && session ? (
                <>
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-white">
                      {session.name?.trim() || session.email.split("@")[0]}
                    </p>
                    <p className="truncate text-xs text-slate-400">{session.email}</p>
                  </div>
                  <Link
                    href="/dashboard"
                    onClick={() => setOpen(false)}
                    className={`rounded-md px-3 py-2.5 text-sm font-medium ${
                      pathname.startsWith("/dashboard")
                        ? "bg-white/[0.06] text-white"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    Dashboard
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setOpen(false)}
                    className={`rounded-md px-3 py-2.5 text-sm font-medium ${
                      pathname === "/settings"
                        ? "bg-white/[0.06] text-white"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    Settings
                  </Link>
                  <Link
                    href="/#audit"
                    onClick={() => setOpen(false)}
                    className="mt-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14]"
                  >
                    Run free audit
                    <ArrowRight size={15} />
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="mt-1 inline-flex items-center justify-center rounded-md border border-white/10 bg-white/[0.02] px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/sign-in"
                    onClick={() => setOpen(false)}
                    className="rounded-md px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/#audit"
                    onClick={() => setOpen(false)}
                    className="mt-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14]"
                  >
                    Run free audit
                    <ArrowRight size={15} />
                  </Link>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </header>
  );
}
