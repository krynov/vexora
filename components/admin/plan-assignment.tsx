"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Save,
  Ticket,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/admin-shell";
import { PlanAuditLogsPanel } from "@/components/admin/plan-logs";
import type { PlanId } from "@/lib/plans/config";

const DEFAULT_DAYS = "30";
const TICKET_REF_PATTERN = /^VX-[0-9A-F]{6}$/;

const PLAN_OPTIONS: readonly {
  id: PlanId;
  label: string;
  summary: string;
}[] = [
  { id: "free", label: "Free", summary: "2 audits/day · no expiry" },
  { id: "growth", label: "Growth", summary: "5 audits/day · 30 req/min API" },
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
  return Number.isNaN(date.getTime()) ? "—" : expiryFormatter.format(date);
}

function planLabel(plan: string): string {
  if (plan === "free") return "Free";
  if (plan === "growth") return "Growth";
  if (plan === "pro") return "Pro";
  return plan;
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

function PlanAssignmentForm({ onUpdated }: { onUpdated: () => void }) {
  const { lock } = useAdminSession();
  const [identifier, setIdentifier] = useState("");
  const [plan, setPlan] = useState<PlanId>("growth");
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [ticketRef, setTicketRef] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<AssignmentResult | null>(null);

  const isFree = plan === "free";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const target = identifier.trim();
    if (!target) {
      setError("Enter the user's uid or email address.");
      return;
    }

    const payload: Record<string, unknown> = {
      plan,
      note: note.trim(),
    };

    if (target.includes("@")) {
      payload.email = target.toLowerCase();
    } else {
      payload.uid = target;
    }

    if (!isFree) {
      const trimmedDays = days.trim();
      if (!/^\d+$/.test(trimmedDays)) {
        setError("Days must be a whole number between 1 and 3650.");
        return;
      }
      const value = Number(trimmedDays);
      if (!Number.isInteger(value) || value < 1 || value > 3_650) {
        setError("Days must be a whole number between 1 and 3650.");
        return;
      }
      payload.extendDays = value;
    }

    const ref = ticketRef.trim();
    if (ref) {
      const normalised = ref.toUpperCase();
      if (!TICKET_REF_PATTERN.test(normalised)) {
        setError("Ticket reference must look like VX-FA6D97.");
        return;
      }
      payload.ticketRef = normalised;
    }

    setSaving(true);
    setError("");
    setSuccess(null);

    const result = await submitPlanChange(payload);
    setSaving(false);

    if (!result.ok) {
      if (result.kind === "unauthorized") {
        lock(result.message);
        return;
      }
      setError(result.message);
      return;
    }

    setSuccess(result.result);
    setTicketRef("");
    setNote("");
    onUpdated();
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-6">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <CreditCard size={16} className="text-amber-400" aria-hidden="true" />
          Assign / Extend plan
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
          Manually grant Growth or Pro access (for local / PK transfers or
          support fixes) or clear a user back to Free. Extending the same
          active plan adds the days to the current expiry; otherwise access
          starts now. Every change is written to{" "}
          <code className="font-mono text-[11px] text-slate-300">planAuditLogs</code>.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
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
              onChange={(event) => {
                setIdentifier(event.target.value);
                setError("");
                setSuccess(null);
              }}
              placeholder="Firebase uid or name@example.com"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Emails are looked up with Firebase Auth and resolved to the
              account&apos;s uid before writing.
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
                setError("");
                setSuccess(null);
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
                setError("");
                setSuccess(null);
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
                setError("");
                setSuccess(null);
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
                setError("");
                setSuccess(null);
              }}
              placeholder="Local transfer received"
              maxLength={500}
              autoComplete="off"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>
        </div>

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
                ? ` · expires ${formatExpiry(success.planExpiresAt)}`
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
            disabled={saving}
            className="ux-press inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={15} aria-hidden="true" />
            )}
            {saving ? "Saving plan…" : isFree ? "Set plan to Free" : "Assign / Extend plan"}
          </button>
        </div>
      </form>
    </section>
  );
}

function PlanAssignmentContent() {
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
          Assign or extend a user&apos;s plan and verify the change in the
          recent audit log below. Plan limits stay Free 2/day, Growth 5/day +
          30 req/min and Pro 8/day + 60 req/min.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        <PlanAssignmentForm onUpdated={() => setReloadKey((value) => value + 1)} />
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
      <PlanAssignmentContent />
    </AdminShell>
  );
}
