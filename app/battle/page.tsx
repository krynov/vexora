"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  RotateCw,
  ShieldCheck,
  Swords,
  Trophy,
  XCircle,
} from "lucide-react";
import type { AuditResult } from "@/lib/audit/types";
import type { BattleSummary } from "@/lib/audit/battle";
import { getAuthHeaders } from "@/lib/auth/client-token";
import { LogoMark } from "@/components/logo";
import { AccountMenu } from "@/components/account-menu";
import { ScanConsole } from "@/components/scan-console";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { useSession } from "@/components/use-session";
import { isTurnstileEnabled } from "@/lib/bot/turnstile-client";

interface BattleResponse {
  yours: AuditResult;
  competitor: AuditResult;
  summary: BattleSummary;
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function validUrl(value: string): boolean {
  return /^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(value);
}

function Score({ score, label }: { score: number; label: string }) {
  const color = score >= 8 ? "text-emerald-400" : score >= 5 ? "text-amber-400" : "text-rose-400";
  return (
    <div className="flex items-baseline gap-1">
      <span className={`text-2xl font-semibold ${color}`}>{score.toFixed(1)}</span>
      <span className="text-xs text-slate-500">/ 10 {label}</span>
    </div>
  );
}

function BattleContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { status, session } = useSession();
  const [yourUrl, setYourUrl] = useState(() => params.get("url")?.trim() ?? "");
  const [competitorUrl, setCompetitorUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [battle, setBattle] = useState<BattleResponse | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<number | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [scanTargets, setScanTargets] = useState<string[]>([]);
  const captchaEnabled = isTurnstileEnabled();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [captchaError, setCaptchaError] = useState("");

  const needsSignIn = status === "ready" && !session;
  const needsVerification = Boolean(session && session.emailVerified === false);
  const locked = needsSignIn || needsVerification;

  function retryCaptcha() {
    setCaptchaToken(null);
    setCaptchaError("");
    setCaptchaResetKey((key) => key + 1);
  }

  function handleCaptchaExpire() {
    setCaptchaToken(null);
    setCaptchaError("Security check expired. Complete it again to run the battle.");
    setCaptchaResetKey((key) => key + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (locked) {
      setError(
        needsSignIn
          ? "Sign in and verify your email to unlock Competitor VS Battle."
          : "Verify your email to unlock Competitor VS Battle."
      );
      return;
    }

    const yours = normalizeUrl(yourUrl);
    const competitor = normalizeUrl(competitorUrl);
    if (!validUrl(yours) || !validUrl(competitor)) {
      setError("Enter both a valid site URL and a competitor URL.");
      return;
    }
    if (new URL(yours).hostname === new URL(competitor).hostname) {
      setError("Pick two different sites — comparing a site with itself isn't useful.");
      return;
    }
    if (captchaEnabled && !captchaToken) {
      setError("Wait for the browser check to finish, then run the battle.");
      return;
    }

    setLoading(true);
    setError("");
    setQuotaBlocked(false);
    setBattle(null);
    setScanTargets([yours, competitor]);
    const next = `/battle?url=${encodeURIComponent(yours)}`;

    try {
      const authHeaders = await getAuthHeaders();
      const response = await fetch("/api/battle", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(
          captchaToken
            ? { url: yours, competitorUrl: competitor, captchaToken }
            : { url: yours, competitorUrl: competitor }
        ),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<BattleResponse> & {
        error?: string;
        code?: string;
      };

      const remainingHeader = response.headers.get("X-Audit-Quota-Remaining");
      if (remainingHeader !== null && !Number.isNaN(Number(remainingHeader))) {
        setRemaining(Number(remainingHeader));
      }
      const limitHeader = response.headers.get("X-Audit-Quota-Limit");
      if (limitHeader !== null && !Number.isNaN(Number(limitHeader))) {
        setQuotaLimit(Number(limitHeader));
      }
      if (response.status === 402) {
        setQuotaBlocked(true);
      }

      if (response.status === 401) {
        router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
        return;
      }
      if (response.status === 403) {
        router.replace(`/verify-email?next=${encodeURIComponent(next)}`);
        return;
      }
      if (
        data.code === "captcha_required" ||
        data.code === "captcha_failed" ||
        data.code === "captcha_unavailable"
      ) {
        const message = data.error || "Security check expired. Complete it again to continue.";
        setError(message);
        setCaptchaError(message);
        return;
      }
      if (!response.ok) {
        setError(data.error || "The battle couldn't run. Try again.");
        return;
      }

      setBattle(data as BattleResponse);
    } catch {
      setError("Couldn't reach the audit service. Check your connection and try again.");
    } finally {
      setLoading(false);
      // Tokens are single-use. Whatever happened, the next battle attempt needs
      // a fresh browser check.
      if (captchaEnabled) {
        setCaptchaToken(null);
        setCaptchaResetKey((key) => key + 1);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0E14] text-[#E7E9EE]">
      <header className="border-b border-white/10 bg-[#07090e]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <LogoMark className="h-7 w-7" />
            <span className="text-base font-semibold tracking-tight text-white">Vexora</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/audit"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
            >
              <ArrowLeft size={13} />
              <span className="hidden sm:inline">Single audit</span>
            </Link>
            {status === "ready" && session && <AccountMenu session={session} />}
          </div>
        </div>
      </header>

      <main id="main-content" className="px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/[0.06] px-3 py-1 text-xs font-medium text-amber-200">
            <Swords size={13} />
            Competitor VS Battle
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Two live audits. One clear winner.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Both sites run through the same read-only engine and the same security guards. A battle
            uses one scan from your daily account allowance (2/day on Free, 5/day on Standard, 8/day
            on Pro, shared with web audits and the Developer API).
          </p>

          {locked ? (
            <div className="mt-8 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-6">
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                <Lock size={16} />
                Competitor VS Battle is locked
              </p>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-amber-200/75">
                Sign in and verify your email to unlock Competitor VS Battle. Nothing will run until
                both checks pass.
              </p>
              <Link
                href={
                  needsSignIn
                    ? "/sign-in?next=%2Fbattle"
                    : "/verify-email?next=%2Fbattle"
                }
                className="ux-press mt-4 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                {needsSignIn ? "Sign in" : "Verify email"}
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : (
            <>
              <form
                onSubmit={handleSubmit}
                className="mt-8 rounded-xl border border-white/10 bg-white/[0.02] p-5 sm:p-6"
              >
                <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                  <div>
                    <label
                      htmlFor="your-url"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400"
                    >
                      Your site
                    </label>
                    <input
                      id="your-url"
                      type="text"
                      inputMode="url"
                      value={yourUrl}
                      onChange={(event) => setYourUrl(event.target.value)}
                      placeholder="yourwebsite.com"
                      className="w-full rounded-md border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                    />
                  </div>
                  <span className="hidden h-10 items-center text-sm font-bold text-amber-400 sm:flex">
                    VS
                  </span>
                  <div>
                    <label
                      htmlFor="competitor-url"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400"
                    >
                      Competitor
                    </label>
                    <input
                      id="competitor-url"
                      type="text"
                      inputMode="url"
                      value={competitorUrl}
                      onChange={(event) => setCompetitorUrl(event.target.value)}
                      placeholder="competitor.com"
                      className="w-full rounded-md border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                    />
                  </div>
                </div>

                {captchaEnabled && (
                  <div className="mt-4 rounded-xl border border-white/10 bg-zinc-900/70 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                          <ShieldCheck size={15} className="text-amber-400" />
                          Security check
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">
                          {captchaToken
                            ? "Verified — your battle is ready to run."
                            : "Complete the quick check to run the battle."}
                        </p>
                      </div>
                      {captchaToken ? (
                        <span className="inline-flex items-center justify-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 size={14} />
                          Verified
                        </span>
                      ) : (
                        <div className="flex justify-center rounded-lg border border-white/10 bg-black/30 px-3 py-2">
                          <TurnstileWidget
                            action="battle"
                            onToken={(token) => {
                              setCaptchaError("");
                              setCaptchaToken(token);
                            }}
                            onError={(message) => {
                              setCaptchaToken(null);
                              setCaptchaError(message);
                            }}
                            onExpire={handleCaptchaExpire}
                            resetKey={captchaResetKey}
                            className="flex min-h-[65px] items-center justify-center"
                          />
                        </div>
                      )}
                    </div>
                    {captchaError && !captchaToken && (
                      <div
                        role="alert"
                        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2"
                      >
                        <p className="text-xs leading-relaxed text-rose-200">{captchaError}</p>
                        <button
                          type="button"
                          onClick={retryCaptcha}
                          className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                        >
                          <RotateCw size={12} />
                          Retry check
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={loading || (captchaEnabled && !captchaToken)}
                    className="ux-press inline-flex items-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Scanning both sites
                      </>
                    ) : (
                      <>
                        <Swords size={16} />
                        Run battle
                      </>
                    )}
                  </button>
                  <p className="text-xs text-slate-500">
                    {remaining !== null
                      ? `${remaining} of ${quotaLimit ?? "?"} daily scans left today (resets 00:00 UTC).`
                      : "Read-only scans. No login, no writes to either site."}
                  </p>
                </div>

                {error && (
                  <div role="alert" className="mt-3 space-y-2">
                    <p className="text-sm text-rose-400">{error}</p>
                    {quotaBlocked && (
                      <Link
                        href="/pricing"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200"
                      >
                        Compare plans for more daily audits
                        <ArrowRight size={13} />
                      </Link>
                    )}
                  </div>
                )}
              </form>

              {loading && (
                <ScanConsole
                  targets={scanTargets}
                  variant="battle"
                  className="mx-auto mt-8 max-w-xl"
                />
              )}

              {battle && (
                <div className="mt-8 space-y-6">
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400/10 text-amber-300">
                          <Trophy size={20} />
                        </span>
                        <div>
                          <p className="text-lg font-semibold text-white">
                            {battle.summary.winner === "yours"
                              ? `${battle.yours.hostname} wins by +${battle.summary.lead.toFixed(1)} pts`
                              : battle.summary.winner === "competitor"
                                ? `${battle.competitor.hostname} leads by ${battle.summary.lead.toFixed(1)} pts`
                                : "It's a tie"}
                          </p>
                          <p className="mt-0.5 text-sm text-slate-400">
                            Overall score comparison from live checks.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div>
                          <p className="truncate text-xs text-slate-400">{battle.yours.hostname}</p>
                          <Score score={battle.summary.yourScore} label="yours" />
                        </div>
                        <div>
                          <p className="truncate text-xs text-slate-400">
                            {battle.competitor.hostname}
                          </p>
                          <Score score={battle.summary.competitorScore} label="theirs" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
                    <h2 className="text-lg font-semibold text-white">Category head-to-head</h2>
                    <div className="mt-4 space-y-3">
                      {battle.summary.categories.map((category) => (
                        <div
                          key={category.id}
                          className="rounded-lg border border-white/[0.06] bg-black/20 p-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-slate-200">{category.title}</p>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                category.winner === "yours"
                                  ? "bg-emerald-400/10 text-emerald-300"
                                  : category.winner === "competitor"
                                    ? "bg-rose-400/10 text-rose-300"
                                    : "bg-white/5 text-slate-400"
                              }`}
                            >
                              {category.winner === "yours" ? (
                                <>
                                  <CheckCircle2 size={11} /> You lead
                                </>
                              ) : category.winner === "competitor" ? (
                                <>
                                  <XCircle size={11} /> Behind
                                </>
                              ) : (
                                "Tie"
                              )}
                            </span>
                          </div>
                          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                            {(
                              [
                                ["You", category.yours, "bg-amber-400"],
                                ["Them", category.competitor, "bg-slate-400"],
                              ] as const
                            ).map(([label, score, color]) => (
                              <div key={label} className="flex items-center gap-2">
                                <span className="w-9 text-[11px] text-slate-500">{label}</span>
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
                                  <div
                                    className={`h-1.5 rounded-full ${color}`}
                                    style={{ width: `${Math.max(0, Math.min(100, score * 10))}%` }}
                                  />
                                </div>
                                <span className="w-8 text-right text-xs tabular-nums text-slate-300">
                                  {score.toFixed(1)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.04] p-5">
                      <h3 className="text-sm font-semibold text-emerald-300">Where you win</h3>
                      {battle.summary.strengths.length > 0 ? (
                        <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
                          {battle.summary.strengths.map((category) => (
                            <li key={category.id}>
                              {category.title}{" "}
                              <span className="text-emerald-300">
                                +{category.lead.toFixed(1)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">No category lead yet.</p>
                      )}
                    </div>
                    <div className="rounded-xl border border-rose-400/15 bg-rose-400/[0.04] p-5">
                      <h3 className="text-sm font-semibold text-rose-300">Where you&apos;re behind</h3>
                      {battle.summary.gaps.length > 0 ? (
                        <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
                          {battle.summary.gaps.map((category) => (
                            <li key={category.id}>
                              {category.title}{" "}
                              <span className="text-rose-300">{category.lead.toFixed(1)}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-sm text-slate-400">
                          You&apos;re ahead or tied in every scored category.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href={`/audit?url=${encodeURIComponent(battle.yours.finalUrl)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
                    >
                      Full report: your site
                      <ArrowRight size={15} />
                    </Link>
                    <Link
                      href={`/audit?url=${encodeURIComponent(battle.competitor.finalUrl)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.06]"
                    >
                      Full report: competitor
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                  <p className="text-center text-xs text-slate-500">
                    Full reports are separate audits and use another scan from your quota.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function BattlePage() {
  return (
    <Suspense fallback={null}>
      <BattleContent />
    </Suspense>
  );
}
