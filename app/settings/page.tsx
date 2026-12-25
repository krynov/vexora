"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
import { AccountPlanCard } from "@/components/account-plan-card";
import {
  setSessionEmailVerified,
  signOut,
  updateSessionName,
  type SessionInfo,
} from "@/lib/auth/session";
import { useAuthMode } from "@/lib/auth/use-auth-mode";
import { refreshVerifiedIdentity } from "@/lib/auth/client-token";
import {
  deleteFirebaseAccount,
  isFirebaseConfigured,
  resendVerificationEmail,
  updateDisplayName,
} from "@/lib/auth/provider";
import { clearReportsFromCloud } from "@/lib/report/cloud";
import { useCloudStatus } from "@/components/use-cloud-status";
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
  const cloudStatus = useCloudStatus();
  const synced = Boolean(session) && cloudStatus === "synced";
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");

  const rawReports = useSyncExternalStore(
    subscribeSavedReports,
    getSavedReportsSnapshot,
    getServerSavedReportsSnapshot
  );
  const reportCount = listSavedReportsFrom(rawReports).length;
  const name = nameDraft ?? session?.name ?? "";

  useEffect(() => {
    if (!realAuth || !isFirebaseConfigured()) return;

    let active = true;
    let unsubscribe = () => {};
    let removeRefresh = () => {};

    void (async () => {
      try {
        const [{ auth }, { onAuthStateChanged }] = await Promise.all([
          import("@/lib/firebase"),
          import("firebase/auth"),
        ]);
        if (!active) return;

        const refresh = () => {
          const user = auth.currentUser;
          if (!user) return;
          void user
            .reload()
            .then(() => {
              const verified = auth.currentUser?.emailVerified ?? false;
              if (active) {
                setEmailVerified(verified);
                setSessionEmailVerified(verified);
              }
            })
            .catch(() => {});
        };
        const refreshWhenVisible = () => {
          if (document.visibilityState === "visible") refresh();
        };

        unsubscribe = onAuthStateChanged(auth, (user) => {
          if (active) setEmailVerified(user ? user.emailVerified : null);
        });

        // Verification happens in another tab (the inbox), so re-check when the
        // person comes back instead of making them reload the whole page.
        window.addEventListener("focus", refresh);
        document.addEventListener("visibilitychange", refreshWhenVisible);
        removeRefresh = () => {
          window.removeEventListener("focus", refresh);
          document.removeEventListener("visibilitychange", refreshWhenVisible);
        };
      } catch {
        // The verification badge is best-effort; the rest of settings still works.
      }
    })();

    return () => {
      active = false;
      unsubscribe();
      removeRefresh();
    };
  }, [realAuth]);

  function handleSaveName() {
    if (!session) return;
    updateSessionName(name);
    if (realAuth) void updateDisplayName(name);
    setNameDraft(null);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  async function handleResendVerification() {
    setVerifyBusy(true);
    setVerifyMessage("");
    const result = await resendVerificationEmail();
    setVerifyMessage(
      result.ok ? "Verification email sent. Check your inbox and spam folder." : result.message
    );
    setVerifyBusy(false);
  }

  async function handleCheckVerification() {
    setVerifyBusy(true);
    setVerifyMessage("");
    const identity = await refreshVerifiedIdentity();
    if (identity) {
      setEmailVerified(identity.emailVerified);
      setSessionEmailVerified(identity.emailVerified);
      setVerifyMessage(
        identity.emailVerified
          ? "Email verified. Audits are unlocked."
          : "Not verified yet. Open the link in your inbox, then check again."
      );
    } else {
      setVerifyMessage("Couldn't check verification state. Sign in again and retry.");
    }
    setVerifyBusy(false);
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
    void clearReportsFromCloud();
  }

  async function handleDeleteAccount() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }

    setDeleteError("");
    setDeleting(true);
    try {
      if (realAuth) {
        // Best-effort cloud cleanup. If Firestore is unavailable, still let the
        // person delete their account instead of leaving them stuck on
        // "Deleting…" forever.
        await Promise.race([
          clearReportsFromCloud(),
          new Promise((resolve) => window.setTimeout(resolve, 4000)),
        ]);
        const result = await deleteFirebaseAccount();
        if (!result.ok) {
          setDeleteError(result.message);
          return;
        }
      }
      clearSavedReports();
      signOut();
      router.push("/");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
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

            {/* PLAN */}
            <AccountPlanCard />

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

              {realAuth && emailVerified === false && (
                <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-4">
                  <p className="text-sm font-medium text-amber-200">Verify your email address</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-200/70">
                    We sent a confirmation link when you signed up. Verifying keeps password reset
                    working if you ever lose access.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCheckVerification}
                      disabled={verifyBusy}
                      className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {verifyBusy && <Loader2 size={12} className="animate-spin" />}
                      I&apos;ve verified my email
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={verifyBusy}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Resend verification email
                    </button>
                    {verifyMessage && (
                      <p role="status" className="text-xs text-amber-200/80">
                        {verifyMessage}
                      </p>
                    )}
                  </div>
                </div>
              )}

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
                  ? "No saved reports yet."
                  : `${reportCount} saved report${reportCount === 1 ? "" : "s"} cached in this browser${
                      synced ? " and synced to your account" : ""
                    }.`}
              </p>
              {session && cloudStatus === "unavailable" && (
                <p className="mt-1 text-xs text-amber-300/80">
                  Cloud sync is unavailable right now, so reports stay in this browser.
                </p>
              )}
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
              <h2 className="text-base font-semibold text-rose-200">
                {realAuth ? "Delete account" : "Delete device data"}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-rose-200/70">
                {realAuth
                  ? "Permanently deletes your Vexora account, your saved reports, audit history and API keys, and your sign-in on all devices. This cannot be undone."
                  : "Removes the preview session and every saved report from this browser."}
              </p>

              {deleteError && (
                <p role="alert" className="mt-3 text-sm text-rose-300">
                  {deleteError}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/90 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {deleting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Trash2 size={15} />
                  )}
                  {deleting
                    ? "Deleting…"
                    : confirmDelete
                      ? "Click again to confirm"
                      : realAuth
                        ? "Delete my account"
                        : "Delete local data"}
                </button>
                {confirmDelete && !deleting && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setDeleteError("");
                    }}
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
