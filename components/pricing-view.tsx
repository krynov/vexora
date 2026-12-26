"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CreditCard,
  Gauge,
  Landmark,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { useSession } from "@/components/use-session";
import { getAuthHeaders } from "@/lib/auth/client-token";
import {
  getCheckoutLinks,
  PLANS,
  type CheckoutEnv,
  type PaidPlanId,
  type PlanId,
} from "@/lib/plans/config";

// Direct `process.env.NEXT_PUBLIC_*` reads so Next.js can inline these values
// into the browser bundle. Passing `process.env` wholesale would not inline.
const CHECKOUT_ENV: CheckoutEnv = {
  NEXT_PUBLIC_KELVIQ_STANDARD_URL: process.env.NEXT_PUBLIC_KELVIQ_STANDARD_URL,
  NEXT_PUBLIC_KELVIQ_PRO_URL: process.env.NEXT_PUBLIC_KELVIQ_PRO_URL,
  NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL: process.env.NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL,
  NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL: process.env.NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL,
  NEXT_PUBLIC_CRYPTO_GROWTH_URL: process.env.NEXT_PUBLIC_CRYPTO_GROWTH_URL,
  NEXT_PUBLIC_CRYPTO_PRO_URL: process.env.NEXT_PUBLIC_CRYPTO_PRO_URL,
};

const CHECKOUT_LINKS: Record<PaidPlanId, ReturnType<typeof getCheckoutLinks>> = {
  growth: getCheckoutLinks("growth", CHECKOUT_ENV),
  pro: getCheckoutLinks("pro", CHECKOUT_ENV),
};

interface PlanLoad {
  uid: string;
  plan: PlanId | null;
  planExpiresAt: number | null;
}

function formatExpiry(ms: number | null): string {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function limitLabel(planId: PlanId, auditsPerDay: number, apiRequestsPerMinute: number): string {
  return planId === "free"
    ? `${auditsPerDay} audits/day · shared web + API`
    : `${auditsPerDay} audits/day · API ${apiRequestsPerMinute} req/min`;
}

function PaidActions({ plan }: { plan: PaidPlanId }) {
  const links = CHECKOUT_LINKS[plan];
  const primaryExternal = links.primaryExternal
    ? { target: "_blank", rel: "noreferrer noopener" }
    : {};
  const primaryTone =
    plan === "growth"
      ? "bg-amber-400 text-[#0A0E14] hover:bg-amber-300"
      : "bg-white text-[#0A0E14] hover:bg-slate-200";

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5">
        <Link
          href={links.primaryHref}
          {...primaryExternal}
          className={`ux-press group inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-transparent px-4 py-2.5 text-sm font-semibold transition-colors ${primaryTone}`}
        >
          Upgrade now
          <ArrowRight size={15} className="ux-arrow shrink-0" />
        </Link>
        {links.cryptoHref && (
          <Link
            href={links.cryptoHref}
            target="_blank"
            rel="noreferrer noopener"
            className="ux-press inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            <CreditCard size={15} className="shrink-0" />
            Pay with crypto
          </Link>
        )}
        <Link
          href={links.localHref}
          className="ux-press inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-transparent px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white"
        >
          <Landmark size={15} className="shrink-0" />
          Or pay another way
        </Link>
      </div>
      <p className="mt-3 flex min-h-[3.5rem] items-center justify-center rounded-lg border border-white/[0.06] bg-black/15 px-3 py-2 text-center text-[11px] leading-relaxed text-slate-500">
        30 days of access per payment. Returns to Free automatically at expiry.
      </p>
    </div>
  );
}

function CurrentPlanActions({
  paid,
  expiry,
}: {
  paid: boolean;
  expiry: number | null;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5">
        <Link
          href="/settings"
          className="ux-press inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-transparent bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07100c] transition-colors hover:bg-emerald-300"
        >
          Manage in account
          <ArrowRight size={15} className="shrink-0" />
        </Link>
        <Link
          href="/reports"
          className="ux-press inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white"
        >
          View saved reports
        </Link>
      </div>
      <p className="mt-3 flex min-h-[3.5rem] items-center justify-center rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2 text-center text-[11px] leading-relaxed text-emerald-200/85">
        {paid
          ? `Downgrade automatically at expiry${expiry ? ` on ${formatExpiry(expiry)}` : ""}.`
          : "Free forever — 2 audits/day reset at 00:00 UTC."}
      </p>
    </div>
  );
}

function FreeActions({ signedIn }: { signedIn: boolean }) {
  if (signedIn) {
    return <CurrentPlanActions paid={false} expiry={null} />;
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5">
        <Link
          href="/sign-up"
          className="ux-press inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.1]"
        >
          Start free
          <ArrowRight size={15} className="shrink-0" />
        </Link>
        <Link
          href="/sample-report"
          className="ux-press inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-transparent px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-white"
        >
          See a sample report
        </Link>
      </div>
      <p className="mt-3 flex min-h-[3.5rem] items-center justify-center rounded-lg border border-white/5 bg-black/15 px-3 py-2 text-center text-[11px] leading-relaxed text-slate-500">
        No card required. 2 audits/day reset at 00:00 UTC, and you can upgrade any time.
      </p>
    </div>
  );
}

export function PricingView() {
  const { status, session } = useSession();
  const uid = session?.uid ?? null;
  const [loaded, setLoaded] = useState<PlanLoad | null>(null);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const requestUid = uid;

    void (async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (active) {
            setLoaded({ uid: requestUid, plan: "free", planExpiresAt: null });
          }
          return;
        }
        const response = await fetch("/api/account/plan", {
          headers,
          cache: "no-store",
        });
        if (!response.ok) {
          if (active) {
            setLoaded({ uid: requestUid, plan: "free", planExpiresAt: null });
          }
          return;
        }
        const data = (await response.json()) as {
          plan?: PlanId;
          planExpiresAt?: number | null;
        };
        if (!active) return;
        const plan =
          data.plan === "growth" || data.plan === "pro" || data.plan === "free"
            ? data.plan
            : "free";
        setLoaded({
          uid: requestUid,
          plan,
          planExpiresAt: typeof data.planExpiresAt === "number" ? data.planExpiresAt : null,
        });
      } catch {
        if (active) {
          setLoaded({ uid: requestUid, plan: "free", planExpiresAt: null });
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [uid]);

  const signedIn = status === "ready" && Boolean(session);
  const planLoad = signedIn && loaded?.uid === uid ? loaded : null;
  const currentPlan = planLoad?.plan ?? null;
  const planPending = signedIn && planLoad === null;

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main
        id="main-content"
        className="relative isolate overflow-hidden px-4 py-16 text-[#E7E9EE] sm:px-6 sm:py-20 lg:px-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[-12rem] -z-10 h-[28rem] w-[42rem] max-w-full -translate-x-1/2 rounded-full bg-amber-400/[0.08] blur-[110px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-8rem] top-40 -z-10 h-72 w-72 rounded-full bg-emerald-400/[0.05] blur-[100px]"
        />

        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              Pricing
            </p>
            <h1 className="mt-3 text-balance text-3xl font-black tracking-tight text-white sm:text-4xl lg:text-5xl">
              Start free. Scale when you ship more.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-400">
              Every plan runs the same real audit engine — live headers, DNS, TLS,
              performance and accessibility checks with copy-ready fixes.
            </p>
          </div>

          {signedIn && planPending && (
            <p
              role="status"
              className="mx-auto mt-6 flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-slate-400"
            >
              <Loader2 size={13} className="animate-spin" />
              Checking your current plan…
            </p>
          )}

          <div className="mt-14 grid items-stretch gap-6 lg:grid-cols-3 lg:gap-5">
            {PLANS.map((plan) => {
              const isCurrent = currentPlan === plan.id;
              const isPaid = plan.id !== "free";
              const paidPlan = isPaid ? (plan.id as PaidPlanId) : null;

              const cardTone = isCurrent
                ? "border-emerald-400/55 bg-emerald-400/[0.045] shadow-[0_0_0_1px_rgba(52,211,153,0.22),0_28px_70px_-30px_rgba(16,185,129,0.45)]"
                : plan.popular
                  ? "border-amber-400/40 bg-gradient-to-b from-amber-400/[0.10] via-[#0d1017] to-[#0a0d13] shadow-[0_28px_70px_-34px_rgba(245,158,11,0.38)]"
                  : "border-white/10 bg-white/[0.02]";

              return (
                <div
                  key={plan.id}
                  className={`relative flex min-w-0 flex-col rounded-2xl border p-6 transition-colors sm:p-7 ${cardTone}`}
                >
                  {plan.popular && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#0A0E14] shadow-[0_6px_20px_-6px_rgba(251,191,36,0.65)]">
                      Most popular
                    </span>
                  )}

                  <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-white">{plan.name}</h2>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300">
                        <ShieldCheck size={12} className="shrink-0" />
                        Your current plan
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 min-h-[2.75rem] text-sm leading-relaxed text-slate-400">
                    {plan.tagline}
                  </p>

                  <div className="mt-4 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                    <span className="text-4xl font-black tracking-tight text-white">
                      {plan.priceLabel}
                    </span>
                    <span className="text-sm text-slate-400">
                      {plan.id === "free" ? plan.cadence : `${plan.cadence} · 30 days`}
                    </span>
                  </div>

                  <div className="mt-4 inline-flex w-fit max-w-full items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-slate-300">
                    <Gauge size={13} className="shrink-0 text-amber-300" />
                    <span className="min-w-0 break-words">
                      {limitLabel(plan.id, plan.auditsPerDay, plan.apiRequestsPerMinute)}
                    </span>
                  </div>

                  <ul className="mt-5 flex-1 space-y-2.5">
                    {plan.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex min-w-0 items-start gap-2.5 text-sm leading-relaxed text-slate-300"
                      >
                        <Check
                          size={16}
                          className={`mt-0.5 shrink-0 ${
                            plan.popular ? "text-amber-300" : "text-emerald-400"
                          }`}
                        />
                        <span className="min-w-0 break-words">{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6">
                    {isCurrent ? (
                      <CurrentPlanActions
                        paid={isPaid}
                        expiry={planLoad?.planExpiresAt ?? null}
                      />
                    ) : !isPaid ? (
                      <FreeActions signedIn={signedIn} />
                    ) : (
                      <PaidActions plan={paidPlan as PaidPlanId} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                Daily resets
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Audit allowances reset every day at 00:00 UTC and are shared across
                web audits, battles and the Developer API.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
                Flexible payment
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Card payments use Kelviq checkout. For local / PK transfers, send an
                upgrade request through{" "}
                <Link
                  href="/contact?topic=upgrade&plan=growth&method=local"
                  className="text-amber-300 underline-offset-2 hover:underline"
                >
                  contact
                </Link>
                . Each payment gives 30 days of access, then the plan returns to Free
                automatically at expiry.
              </p>
            </div>
          </div>

          <p className="mt-8 text-center text-sm text-slate-500">
            Every plan runs the same 400 live checks across 20 categories.{" "}
            <Link href="/features" className="text-amber-300 hover:text-amber-200">
              See what&apos;s included
            </Link>
            .
          </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
