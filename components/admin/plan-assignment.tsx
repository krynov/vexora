"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Save,
  ShieldAlert,
  Sparkles,
  Ticket,
  UserSearch,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/admin-shell";
import { PlanAuditLogsPanel } from "@/components/admin/plan-logs";
import { readPlanHandoffParams } from "@/lib/admin/handoff";
import type { PlanId } from "@/lib/plans/config";
import {
  PLAN_PRESETS,
  applyPlanPreset,
  buildAdminPlanPayload,
  requiresDowngradeConfirmation,
  type PlanPresetId,
} from "@/lib/plans/admin-presets";
import {
  classifyPreviewTarget,
  parsePlanPreviewResponse,
  type PlanPreview,
} from "@/lib/plans/preview";

const DEFAULT_DAYS = "30";

const PLAN_OPTIONS: readonly {
  id: PlanId;
  label: string;
  summary: string;
}[] = [
  { id: "free", label: "Free", summary: "2 audits/day · no expiry" },
  { id: "growth", label: "Standard", summary: "5 audits/day · 30 req/min API" },
  { id: "pro", label: "Pro", summary: "8 audits/day · 60 req/min API" },
];

const expiryFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function formatExpiry(ms: number | null): string {
  if (ms === null) return "No expiry";
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "Unknown" : expiryFormatter.format(date);
}

function planLabel(plan: string): string {
  if (plan === "free") return "Free";
  if (plan === "growth") return "Standard";
  if (plan === "pro") return "Pro";
  return plan;
}

function providerLabel(provider: string): string {
  switch (provider) {
    case "kelviq":
      return "Kelviq";
    case "lemonsqueezy":
      return "Lemon Squeezy";
    case "manual":
      return "Manual / local transfer";
    case "crypto":
      return "Crypto transfer";
    case "none":
      return "No billing provider";
    default:
      return provider ? provider.replace(/_/g, " ") : "—";
  }
}

function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    assign: "Assigned",
    extend: "Extended",
    renew: "Renewed",
    change: "Changed",
    downgrade: "Downgraded",
  };
  return labels[action] ?? action;
}

interface AssignmentResult {
  uid: string;
  action: string;
  plan: string;
  planExpiresAt: number | null;
  auditLogId: string;
}

type SubmitResult =
  | { ok: true; result: AssignmentResult }
  | {
      ok: false;
      kind: "unauthorized" | "error";
      message: string;
    };

async function submitPlanChange(payload: Record<string, unknown>): Promise<SubmitResult> {
  try {
    const response = await fetch("/api/admin/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => ({}))) as {
      ok?: unknown;
      uid?: unknown;
      action?: unknown;
      plan?: unknown;
      planExpiresAt?: unknown;
      auditLogId?: unknown;
      error?: unknown;
    };

    if (response.ok && body.ok === true) {
      return {
        ok: true,
        result: {
          uid: typeof body.uid === "string" ? body.uid : "",
          action: typeof body.action === "string" ? body.action : "",
          plan: typeof body.plan === "string" ? body.plan : "",
          planExpiresAt:
            typeof body.planExpiresAt === "number" ? body.planExpiresAt : null,
          auditLogId: typeof body.auditLogId === "string" ? body.auditLogId : "",
        },
      };
    }

    if (response.status === 401) {
      return {
        ok: false,
        kind: "unauthorized",
        message: "Your admin session is no longer authorized. Unlock again to continue.",
      };
    }

    return {
      ok: false,
      kind: "error",
      message:
        typeof body.error === "string" && body.error
          ? body.error
          : "Couldn't update the plan right now. Try again in a moment.",
    };
  } catch {
    return {
      ok: false,
      kind: "error",
      message: "Couldn't reach the admin service. Check your connection and try again.",
    };
  }
}

interface PlanAssignmentFormProps {
  onUpdated: () => void;
  /** Prefill handed off from `/admin/tickets` (empty when absent). */
  initialIdentifier: string;
  initialTicketRef: string;
  /** Run the read-only preview as soon as the form opens. */
  autoPreview: boolean;
}

function PlanAssignmentForm({
  onUpdated,
  initialIdentifier,
  initialTicketRef,
  autoPreview,
}: PlanAssignmentFormProps) {
  const { lock } = useAdminSession();
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [plan, setPlan] = useState<PlanId>("growth");
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [ticketRef, setTicketRef] = useState(initialTicketRef);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<AssignmentResult | null>(null);
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [confirming, setConfirming] = useState<PlanId | null>(null);
  const previewSeq = useRef(0);

  const isFree = plan === "free";

  const runPreview = useCallback(
    async (rawTarget: string) => {
      const seq = ++previewSeq.current;
      const target = classifyPreviewTarget(rawTarget);
      if (!target.ok) {
        setPreview(null);
        setPreviewError(target.error);
        setPreviewLoading(false);
        return;
      }

      setPreviewLoading(true);
      setPreviewError("");
      try {
        const query = new URLSearchParams(
          target.target.kind === "email"
            ? { email: target.target.value }
            : { uid: target.target.value }
        );
        const response = await fetch(
          `/api/admin/plans/preview?${query.toString()}`,
          { cache: "no-store", credentials: "same-origin" }
        );
        const payload: unknown = await response.json().catch(() => ({}));
        if (seq !== previewSeq.current) return;

        if (response.status === 401) {
          lock("Your admin session is no longer authorized. Unlock again to continue.");
          return;
        }
        if (!response.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload
              ? (payload as { error?: unknown }).error
              : undefined;
          setPreview(null);
          setPreviewError(
            typeof message === "string" && message
              ? message
              : "Couldn't preview this user right now. Try again in a moment."
          );
          return;
        }

        const parsed = parsePlanPreviewResponse(payload);
        if (!parsed) {
          setPreview(null);
          setPreviewError("The preview returned an unexpected response.");
          return;
        }
        setPreview(parsed);
        setPreviewError("");
      } catch {
        if (seq !== previewSeq.current) return;
        setPreview(null);
        setPreviewError(
          "Couldn't reach the admin service. Check your connection and try again."
        );
      } finally {
        if (seq === previewSeq.current) setPreviewLoading(false);
      }
    },
    [lock]
  );

  // Ticket -> plan handoff: open with a warm preview when an identifier was
  // prefilled from `/admin/tickets`.
  useEffect(() => {
    if (!autoPreview || !initialIdentifier) return;
    const timer = window.setTimeout(() => {
      void runPreview(initialIdentifier);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoPreview, initialIdentifier, runPreview]);

  const previewMatches = useMemo(() => {
    if (!preview) return false;
    const target = classifyPreviewTarget(identifier);
    return target.ok && preview.identifier === target.target.value;
  }, [preview, identifier]);

  const currentPlan = previewMatches && preview ? preview.plan : null;

  function clearFeedback() {
    setConfirming(null);
    setError("");
    setSuccess(null);
  }

  function handleIdentifierChange(value: string) {
    previewSeq.current += 1;
    setIdentifier(value);
    setPreview(null);
    setPreviewError("");
    setPreviewLoading(false);
    clearFeedback();
  }

  function handlePreset(id: PlanPresetId) {
    const next = applyPlanPreset(id);
    setPlan(next.plan);
    if (next.days !== null) setDays(next.days);
    clearFeedback();
  }

  async function sendPlanChange(payload: Record<string, unknown>) {
    if (saving) return;
    setSaving(true);
    setError("");
    setSuccess(null);

    const result = await submitPlanChange(payload);
    setSaving(false);

    if (!result.ok) {
      setConfirming(null);
      if (result.kind === "unauthorized") {
        lock(result.message);
        return;
      }
      setError(result.message);
      return;
    }

    setConfirming(null);
    setSuccess(result.result);
    setTicketRef("");
    setNote("");
    onUpdated();
    // Refresh the preview so the panel reflects the new plan and quota limit.
    if (previewMatches) void runPreview(identifier);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const built = buildAdminPlanPayload({ identifier, plan, days, ticketRef, note });
    if (!built.ok) {
      setConfirming(null);
      setError(built.error);
      return;
    }

    if (requiresDowngradeConfirmation(plan, currentPlan)) {
      if (confirming === plan) return; // The inline Confirm button applies it.
      setError("");
      setSuccess(null);
      setConfirming(plan);
      return;
    }

    void sendPlanChange(built.payload);
  }

  function confirmDowngrade() {
    if (saving || !confirming) return;
    const built = buildAdminPlanPayload({
      identifier,
      plan: confirming,
      days,
      ticketRef,
      note,
    });
    if (!built.ok) {
      setConfirming(null);
      setError(built.error);
      return;
    }
    void sendPlanChange(built.payload);
  }

  const dayLabel = (count: number) => `${count} day${count === 1 ? "" : "s"}`;

  return (
    <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <CreditCard size={16} className="text-amber-400" aria-hidden="true" />
          Assign / Extend plan
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
          Manually grant Standard or Pro access (for local / PK transfers or
          support fixes) or clear a user back to Free. Preview the account
          first to check its current plan, expiry and today&apos;s shared audit
          usage. Extending the same active plan adds the days to the current
          expiry; otherwise access starts now. Downgrades and revokes ask for
          confirmation, and every change is written to{" "}
          <code className="font-mono text-[11px] text-slate-300">planAuditLogs</code>.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">
            <Sparkles size={12} aria-hidden="true" />
            Quick presets
          </span>
          {PLAN_PRESETS.map((preset) => {
            const active = plan === preset.plan && (preset.days === null || days === String(preset.days));
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePreset(preset.id)}
                title={preset.description}
                aria-pressed={active}
                className={`ux-press inline-flex items-center rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  preset.destructive
                    ? "border-rose-400/25 bg-rose-400/[0.07] text-rose-200 hover:bg-rose-400/15"
                    : active
                      ? "border-amber-400/40 bg-amber-400/15 text-amber-100"
                      : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-amber-400/30 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="plan-target"
              className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
            >
              User uid or email
            </label>
            <input
              id="plan-target"
              name="plan-target"
              type="text"
              value={identifier}
              onChange={(event) => handleIdentifierChange(event.target.value)}
              placeholder="Firebase uid or name@example.com"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Emails are looked up with Firebase Auth and resolved to the
              account&apos;s uid before reading or writing.
            </p>
          </div>

          <div>
            <label
              htmlFor="plan-select"
              className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
            >
              Plan
            </label>
            <select
              id="plan-select"
              name="plan-select"
              value={plan}
              onChange={(event) => {
                setPlan(event.target.value as PlanId);
                clearFeedback();
              }}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            >
              {PLAN_OPTIONS.map((option) => (
                <option
                  key={option.id}
                  value={option.id}
                  className="bg-[#0d1117] text-white"
                >
                  {option.label} — {option.summary}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Free keeps 2 audits/day with no paid API burst limit.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void runPreview(identifier)}
              disabled={previewLoading || saving}
              className="ux-press inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-400/10 px-3.5 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-400/15 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {previewLoading ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <UserSearch size={13} aria-hidden="true" />
              )}
              {previewLoading ? "Checking…" : "Preview user"}
            </button>
            <span className="text-[11px] leading-relaxed text-slate-500">
              Read-only: resolves email/uid and shows the current plan, expiry and
              today&apos;s shared audit usage before you submit.
            </span>
          </div>

          {previewError && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-rose-200"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              {previewError}
            </p>
          )}

          {preview && (
            <div
              aria-live="polite"
              aria-label="User plan preview"
              className="ux-pop rounded-xl border border-sky-400/20 bg-sky-400/[0.04] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-100">
                  <UserSearch size={14} aria-hidden="true" />
                  Current account
                </p>
                <span className="text-[10px] uppercase tracking-[0.1em] text-slate-500">
                  Preview only · nothing changed
                </span>
              </div>
              <dl className="mt-3 grid gap-x-5 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                    Resolved uid
                  </dt>
                  <dd className="mt-1 break-all font-mono text-[11px] text-slate-200">
                    {preview.uid}
                  </dd>
                  <dd className="mt-0.5 text-[11px] text-slate-500">
                    {preview.userExists
                      ? "User document exists"
                      : "No user document yet"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                    Current plan
                  </dt>
                  <dd className="mt-1 font-semibold text-white">
                    {planLabel(preview.plan)}
                    {preview.expired && (
                      <span className="ml-1.5 rounded-full border border-rose-400/25 bg-rose-400/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-200">
                        stored {planLabel(preview.storedPlan)} expired
                      </span>
                    )}
                  </dd>
                  <dd className="mt-0.5 break-words text-[11px] text-slate-500">
                    Billing source: {providerLabel(preview.billingProvider)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                    Expiry
                  </dt>
                  <dd className="mt-1 text-slate-200">
                    {preview.planExpiresAt === null
                      ? "No expiry"
                      : formatExpiry(preview.planExpiresAt)}
                  </dd>
                  <dd className="mt-0.5 text-[11px] text-slate-500">
                    {preview.planExpiresAt === null
                      ? "Free plans never expire"
                      : preview.expired
                        ? "Expired · resolves to Free"
                        : preview.daysRemaining !== null
                          ? `${dayLabel(preview.daysRemaining)} remaining`
                          : "Active"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                    Today&apos;s audit usage
                  </dt>
                  <dd className="mt-1 font-semibold tabular-nums text-white">
                    {preview.quota.used} / {preview.quota.limit} used
                  </dd>
                  <dd className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {preview.quota.remaining} left ·{" "}
                    {preview.quota.backend === "redis"
                      ? "shared Upstash counter"
                      : "per-instance memory fallback"}{" "}
                    · resets 00:00 UTC
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="plan-days"
              className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
            >
              Days{" "}
              <span className="normal-case tracking-normal text-slate-600">
                ({isFree ? "not used for Free" : "1–3650"})
              </span>
            </label>
            <input
              id="plan-days"
              name="plan-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={3650}
              step={1}
              value={isFree ? "" : days}
              onChange={(event) => {
                setDays(event.target.value);
                clearFeedback();
              }}
              disabled={isFree}
              placeholder={DEFAULT_DAYS}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="plan-ticket-ref"
              className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
            >
              Ticket reference{" "}
              <span className="normal-case tracking-normal text-slate-600">
                (optional)
              </span>
            </label>
            <input
              id="plan-ticket-ref"
              name="plan-ticket-ref"
              type="text"
              value={ticketRef}
              onChange={(event) => {
                setTicketRef(event.target.value);
                clearFeedback();
              }}
              placeholder="VX-FA6D97"
              maxLength={8}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 font-mono text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>

          <div>
            <label
              htmlFor="plan-note"
              className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
            >
              Reason / note{" "}
              <span className="normal-case tracking-normal text-slate-600">
                (optional)
              </span>
            </label>
            <input
              id="plan-note"
              name="plan-note"
              type="text"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                clearFeedback();
              }}
              placeholder="Local transfer received"
              maxLength={500}
              autoComplete="off"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>
        </div>

        {confirming && (
          <div
            role="alertdialog"
            aria-labelledby="plan-confirm-title"
            aria-describedby="plan-confirm-desc"
            className="rounded-xl border border-rose-400/30 bg-rose-400/[0.07] p-3.5"
          >
            <p
              id="plan-confirm-title"
              className="flex items-center gap-1.5 text-xs font-semibold text-rose-100"
            >
              <ShieldAlert size={14} aria-hidden="true" />
              {confirming === "free"
                ? "Confirm downgrade to Free"
                : `Confirm downgrade to ${planLabel(confirming)}`}
            </p>
            <p
              id="plan-confirm-desc"
              className="mt-1.5 text-[11px] leading-relaxed text-rose-200/85"
            >
              {confirming === "free" ? (
                <>
                  This revokes paid access immediately for{" "}
                  <code className="break-all font-mono text-rose-100">
                    {identifier.trim()}
                  </code>
                  . Free keeps 2 audits/day and the standard API burst limit.
                </>
              ) : (
                <>
                  This moves{" "}
                  <code className="break-all font-mono text-rose-100">
                    {preview?.identifier ?? identifier.trim()}
                  </code>{" "}
                  from {planLabel(preview?.plan ?? "free")} to{" "}
                  {planLabel(confirming)}. The daily audit limit and API burst
                  budget change immediately.
                </>
              )}
              {previewMatches && preview && preview.plan !== confirming ? (
                <>
                  {" "}
                  Current plan: <strong>{planLabel(preview.plan)}</strong>
                  {preview.daysRemaining !== null && !preview.expired
                    ? ` (${dayLabel(preview.daysRemaining)} remaining)`
                    : ""}
                  .
                </>
              ) : null}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={confirmDowngrade}
                disabled={saving}
                className="ux-press inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldAlert size={13} aria-hidden="true" />
                )}
                {saving
                  ? "Applying…"
                  : confirming === "free"
                    ? "Confirm downgrade to Free"
                    : `Confirm downgrade to ${planLabel(confirming)}`}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(null)}
                disabled={saving}
                className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="flex items-start gap-1.5 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-rose-200"
          >
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {success && (
          <p
            role="status"
            className="ux-pop flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-emerald-200"
          >
            <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
            <span>
              {actionLabel(success.action)} <strong>{planLabel(success.plan)}</strong>{" "}
              for{" "}
              <code className="break-all font-mono text-emerald-100">
                {success.uid}
              </code>
              {success.plan !== "free" && success.planExpiresAt !== null
                ? ` — expires ${formatExpiry(success.planExpiresAt)}`
                : ""}
              {success.auditLogId ? (
                <span className="text-emerald-300/70">
                  {" "}
                  · audit #{success.auditLogId}
                </span>
              ) : null}
            </span>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
            <KeyRound size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
            Sent with your admin session cookie only — no key is stored in the
            browser.
          </p>
          <button
            type="submit"
            disabled={saving || confirming !== null}
            className="ux-press inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : isFree ? (
              <ShieldAlert size={15} aria-hidden="true" />
            ) : (
              <Save size={15} aria-hidden="true" />
            )}
            {saving ? "Saving…" : isFree ? "Set plan to Free" : "Assign / Extend plan"}
          </button>
        </div>
      </form>
    </section>
  );
}

function PlanAssignmentContent() {
  const searchParams = useSearchParams();
  const queryString = searchParams ? searchParams.toString() : "";
  const handoff = useMemo(() => readPlanHandoffParams(queryString), [queryString]);
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <>
      <div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
          <Ticket size={13} aria-hidden="true" />
          Plans
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Plan management
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
          Preview a user&apos;s current plan, expiry and today&apos;s audit
          usage, apply a 30-day preset (or downgrade to Free with
          confirmation), then verify the change in the recent audit log below.
          Plan limits stay Free 2/day, Standard 5/day + 30 req/min and Pro 8/day
          + 60 req/min.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        <PlanAssignmentForm
          onUpdated={() => setReloadKey((value) => value + 1)}
          initialIdentifier={handoff.identifier}
          initialTicketRef={handoff.ticketRef}
          autoPreview={handoff.hasIdentifier}
        />
        <PlanAuditLogsPanel
          limit={25}
          title="Recent plan audit logs"
          description="Latest-first view of planAuditLogs, including manual assignments, extensions, downgrades and payment webhooks."
          reloadKey={reloadKey}
        />
      </div>
    </>
  );
}

export function PlanAssignment() {
  return (
    <AdminShell active="plans">
      <Suspense
        fallback={
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/60 px-4 py-10 text-xs text-slate-400"
          >
            <Loader2 size={14} className="animate-spin text-amber-400" aria-hidden="true" />
            Loading plan management…
          </div>
        }
      >
        <PlanAssignmentContent />
      </Suspense>
    </AdminShell>
  );
}
