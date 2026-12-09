"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Download,
  Loader2,
  LogOut,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { useSession } from "@/components/use-session";
import { signOut, updateSessionName, type SessionInfo } from "@/lib/auth/session";
import { useAuthMode } from "@/lib/auth/use-auth-mode";
import { updateDisplayName } from "@/lib/auth/provider";
import {
  clearSavedReports,
  getSavedReportsSnapshot,
  getServerSavedReportsSnapshot,
  listSavedReports,
  listSavedReportsFrom,
  subscribeSavedReports,
} from "@/lib/report/store";

const cardClass = "rounded-2xl border border-white/10 bg-white/[0.02] p-6";
const labelClass = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400";
const inputClass =
  "w-full rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60";

function initials(session: SessionInfo): string {
  const source = session.name?.trim() || session.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? "V") + (parts[1]?.[0] ?? "");
  return letters.toUpperCase().slice(0, 2);
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function SettingsPage() {
  const router = useRouter();
  const { status, session } = useSession();
  const { checking: authChecking, real: realAuth } = useAuthMode();
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const rawReports = useSyncExternalStore(
    subscribeSavedReports,
    getSavedReportsSnapshot,
    getServerSavedReportsSnapshot
  );
  const reportCount = listSavedReportsFrom(rawReports).length;
  const name = nameDraft ?? session?.name ?? "";

  function handleSaveName() {
    if (!session) return;
    updateSessionName(name);
    if (realAuth) void updateDisplayName(name);
    setNameDraft(null);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  function handleExport() {
    if (!session) return;
    downloadJson(`vexora-account-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      account: session,
      savedReports: listSavedReports(),
    });
  }

  function handleClearReports() {
    clearSavedReports();
  }

  function handleDeleteLocalAccount() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    clearSavedReports();
    signOut();
    router.push("/");
  }

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <h1 className="mt-6 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Account settings
        </h1>
        <p className="mt-2 text-base text-slate-400">
          Your profile, your saved reports, your data — all in one place.
        </p>

        {status === "loading" && (
          <div className={`mt-8 ${cardClass}`}>
            <div className="h-5 w-36 animate-pulse rounded bg-white/[0.06]" />
            <div className="mt-4 h-10 w-full animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="mt-3 h-10 w-2/3 animate-pulse rounded-lg bg-white/[0.04]" />
          </div>
        )}

        {status === "ready" && !session && (
          <div className={`mt-8 text-center ${cardClass}`}>
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/10 text-amber-400">
              <UserRound size={22} />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-white">You&apos;re signed out</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-slate-400">
              Sign in to manage your profile and saved reports.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                href="/sign-in"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-all duration-200 hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              >
                Create account
              </Link>
            </div>
          </div>
        )}

        {status === "ready" && session && (
          <div className="mt-8 space-y-5">
            {/* PROFILE */}
            <section className={cardClass}>
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-sm font-bold text-amber-300 ring-1 ring-inset ring-amber-400/30">
                  {initials(session)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-white">
                    {session.name?.trim() || session.email.split("@")[0]}
                  </h2>
                  <p className="truncate text-sm text-slate-400">{session.email}</p>
                </div>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="display-name" className={labelClass}>
                    Display name
                  </label>
                  <input
                    id="display-name"
                    value={name}
                    onChange={(event) => setNameDraft(event.target.value)}
                    placeholder="Your name"
                    className={inputClass}
                    maxLength={60}
                  />
                </div>
                <div>
                  <label htmlFor="account-email" className={labelClass}>
                    Email
                  </label>
                  <input
                    id="account-email"
                    value={session.email}
                    readOnly
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-all duration-200 hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0"
                >
                  {saved ? <Check size={15} /> : null}
                  {saved ? "Saved" : "Save changes"}
                </button>
                <p className="text-xs text-slate-500">
                  Member since{" "}
                  {new Date(session.at).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
            </section>

            {/* SESSION */}
            <section className={cardClass}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Sign-in &amp; security</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {authChecking
                      ? "Checking the sign-in service…"
                      : realAuth
                        ? "Your session is handled by the hosted auth provider."
                        : "This session lives in this browser only. It is not a security boundary."}
                  </p>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300">
                  <ShieldCheck size={18} />
                </span>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    router.push("/");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                >
                  <LogOut size={15} />
                  Sign out
                </button>
                <Link
                  href="/forgot-password"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                >
                  Reset password
                </Link>
              </div>
            </section>

            {/* DATA */}
            <section className={cardClass}>
              <h2 className="text-base font-semibold text-white">Data &amp; privacy</h2>
              <p className="mt-1 text-sm text-slate-400">
                {reportCount === 0
                  ? "No saved reports in this browser yet."
                  : `${reportCount} saved report${reportCount === 1 ? "" : "s"} in this browser.`}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                >
                  <Download size={15} />
                  Export my data
                </button>
                <button
                  type="button"
                  onClick={handleClearReports}
                  disabled={reportCount === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 size={15} />
                  Clear saved reports
                </button>
              </div>
            </section>

            {/* DANGER */}
            <section className="rounded-2xl border border-rose-400/20 bg-rose-400/[0.04] p-6">
              <h2 className="text-base font-semibold text-rose-200">Delete this device session</h2>
              <p className="mt-1 text-sm leading-relaxed text-rose-200/70">
                Removes the account session and every saved report from this browser. Other devices
                are not affected.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeleteLocalAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/90 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
                >
                  <Trash2 size={15} />
                  {confirmDelete ? "Click again to confirm" : "Delete local data"}
                </button>
                {confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </section>

            {authChecking && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 size={13} className="animate-spin" />
                Verifying the sign-in service in the background.
              </p>
            )}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
