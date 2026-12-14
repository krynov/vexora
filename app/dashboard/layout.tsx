"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, History, KeyRound, LayoutDashboard, Loader2, ShieldCheck } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { useSession } from "@/components/use-session";
import { useAuthMode } from "@/lib/auth/use-auth-mode";

const TABS = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Audits", href: "/dashboard/audits", icon: History },
  { label: "API keys", href: "/dashboard/api-keys", icon: KeyRound },
];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { status, session } = useSession();
  const { checking, real } = useAuthMode();

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
            >
              <ArrowLeft size={15} />
              Back to site
            </Link>
            <h1 className="mt-3 inline-flex items-center gap-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <ShieldCheck size={24} className="text-amber-400" />
              Dashboard
            </h1>
          </div>
          {status === "ready" && session && (
            <p className="truncate text-sm text-slate-400">{session.email}</p>
          )}
        </div>

        {status === "loading" || checking ? (
          <div className="mt-8 flex items-center gap-2 text-sm text-slate-400">
            <Loader2 size={16} className="animate-spin" />
            Loading your workspace…
          </div>
        ) : !session ? (
          <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center">
            <KeyRound size={26} className="mx-auto text-amber-400" />
            <h2 className="mt-4 text-lg font-semibold text-white">Sign in to open your dashboard</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
              Your audit history, score trends and API keys live with your account. Sign in to see
              them on every device.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                href="/sign-in?next=/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up?next=/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              >
                Create account
              </Link>
            </div>
          </div>
        ) : !real || !session.uid ? (
          <div className="mt-10 rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-6">
            <h2 className="text-base font-semibold text-amber-200">Hosted account required</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-amber-200/80">
              This is a device-local preview session, so there is no server-side history yet. Sign in
              with a Firebase account to unlock the dashboard and API keys. Your browser-saved
              reports are still available.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/sign-in?next=/dashboard"
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                Sign in
              </Link>
              <Link
                href="/reports"
                className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
              >
                View saved reports
              </Link>
            </div>
          </div>
        ) : (
          <>
            <nav aria-label="Dashboard sections" className="mt-6 flex flex-wrap gap-1.5">
              {TABS.map((tab) => {
                const active = pathname === tab.href;
                const Icon = tab.icon;
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-white/[0.07] text-white"
                        : "text-slate-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Icon size={15} />
                    {tab.label}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-6">{children}</div>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
