"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CreditCard, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { useSession } from "@/components/use-session";
import { getAuthHeaders } from "@/lib/auth/client-token";
import { getPlan, type PlanId } from "@/lib/plans/config";

interface PlanState {
  email: string;
  plan: PlanId;
  planExpiresAt: number | null;
  planExpiresAtIso: string | null;
  billingProvider: string;
}

interface PlanLoad {
  uid: string;
  state: PlanState | null;
  error: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function providerLabel(provider: string): string {
  switch (provider) {
    case "lemonsqueezy":
      return "Lemon Squeezy";
    case "kelviq":
      return "Kelviq";
    case "manual":
      return "Manual / local transfer";
    case "crypto":
      return "Crypto transfer";
    case "none":
      return "No billing provider";
    default:
      return provider.replace(/_/g, " ");
  }
}

/**
 * Live plan summary for /settings. Reads the effective plan from the server
 * (which auto-downgrades expired paid plans), never trusting a browser flag.
 */
export function AccountPlanCard() {
  const { status, session } = useSession();
  const uid = session?.uid ?? null;
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<PlanLoad | null>(null);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const requestKey = `${uid}:${tick}`;
    void (async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (active) {
            setLoaded({
              uid: requestKey,
              state: {
                email: session?.email ?? "",
                plan: "free",
                planExpiresAt: null,
                planExpiresAtIso: null,
                billingProvider: "none",
              },
              error: "",
            });
          }
          return;
        }
        const response = await fetch("/api/account/plan", {
          headers,
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          plan?: PlanId;
          planExpiresAt?: number | null;
          planExpiresAtIso?: string | null;
          billingProvider?: string;
          email?: string;
          error?: string;
        };
        if (!response.ok) {
          if (active) {
            setLoaded({
              uid: requestKey,
              state: null,
              error: data.error ?? "Couldn't load your plan right now.",
            });
          }
          return;
        }
        const plan: PlanId =
          data.plan === "growth" || data.plan === "pro" || data.plan === "free"
            ? data.plan
            : "free";
        if (active) {
          setLoaded({
            uid: requestKey,
            state: {
              email: data.email ?? session?.email ?? "",
              plan,
              planExpiresAt:
                typeof data.planExpiresAt === "number" ? data.planExpiresAt : null,
              planExpiresAtIso: data.planExpiresAtIso ?? null,
              billingProvider: data.billingProvider ?? "none",
            },
            error: "",
          });
        }
      } catch {
        if (active) {
          setLoaded({
            uid: requestKey,
            state: null,
            error: "Couldn't reach the plan service. Try again in a moment.",
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [uid, tick, session?.email]);

  if (status !== "ready" || !session) return null;

  const currentKey = `${uid}:${tick}`;
  const current = loaded && loaded.uid === currentKey ? loaded : null;
  const loading = current === null;
  const state = current?.state ?? null;
  const error = current?.error ?? "";
  const definition = state ? getPlan(state.plan) : getPlan("free");
  const paid = state !== null && state.plan !== "free";
  const expiryLabel = formatDate(state?.planExpiresAtIso ?? null);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-white">Plan &amp; usage</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-400">
            Your live entitlement, daily audit allowance and Developer API rate.
          </p>
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            paid ? "bg-amber-400/10 text-amber-300" : "bg-emerald-400/10 text-emerald-300"
          }`}
        >
          {paid ? <CreditCard size={18} /> : <Sparkles size={18} />}
        </span>
      </div>

      {loading ? (
        <div className="mt-5 flex items-center gap-2 text-sm text-slate-400">
          <Loader2 size={15} className="animate-spin" />
          Loading your current plan…
        </div>
      ) : error ? (
        <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3.5 py-3">
          <p role="alert" className="text-xs leading-relaxed text-amber-200/85">
            {error}
          </p>
          <button
            type="button"
            onClick={() => setTick((value) => value + 1)}
            className="mt-2.5 rounded-md border border-amber-400/25 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-400/10"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                paid
                  ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
              }`}
            >
              <ShieldCheck size={13} />
              {definition.name} plan
            </span>
            <span className="break-words text-sm text-slate-300">
              {definition.priceLabel}
              {definition.id === "free" ? " · free forever" : `${definition.cadence} · 30 days per payment`}
            </span>
          </div>

          <div className="mt-4 grid gap-2.5 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-black/20 px-3.5 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Daily audits
              </p>
              <p className="mt-0.5 font-medium text-white">
                {definition.auditsPerDay} per day
                <span className="ml-1 text-xs font-normal text-slate-400">
                  (shared web + API)
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/20 px-3.5 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                Developer API
              </p>
              <p className="mt-0.5 font-medium text-white">
                {definition.apiRequestsPerMinute} requests / min
              </p>
            </div>
          </div>

          {paid && (
            <div className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.05] px-3.5 py-3">
              <p className="text-xs leading-relaxed text-emerald-200/90">
                Downgrade automatically at expiry
                {expiryLabel ? ` on ${expiryLabel}` : ""}. Renewing extends access from the
                current expiry date.
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Billing source: {providerLabel(state?.billingProvider ?? "none")}
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white"
            >
              {paid ? "Manage plan" : "Compare plans"}
              <ArrowRight size={13} />
            </Link>
            {!paid && (
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
              >
                <Check size={13} />
                Upgrade for more audits
              </Link>
            )}
            {paid && (
              <Link
                href={`/contact?topic=upgrade&plan=${state?.plan}&method=local`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
              >
                Renew by local / PK transfer
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
