import { normaliseTicketReference } from "@/lib/contact/ticket-shared";
import type { PlanId } from "./config";
import { classifyPreviewTarget } from "./preview";

/**
 * Quick plan presets and downgrade-safety helpers for `/admin/plans`.
 *
 * Pure and client-safe: the assignment form uses these to prefill common
 * grants and to decide when a destructive downgrade needs an explicit
 * confirmation step before `POST /api/admin/plans` is sent.
 */

export type PlanPresetId = "growth-30d" | "pro-30d" | "free";

export interface PlanPreset {
  id: PlanPresetId;
  label: string;
  description: string;
  plan: PlanId;
  /** Days to prefill; null clears the days field (Free has no expiry). */
  days: number | null;
  /** True for presets that revoke paid access and need confirmation. */
  destructive: boolean;
}

export const PLAN_PRESETS: readonly PlanPreset[] = [
  {
    id: "growth-30d",
    label: "30d Standard",
    description: "Grant or extend Standard by 30 days.",
    plan: "growth",
    days: 30,
    destructive: false,
  },
  {
    id: "pro-30d",
    label: "30d Pro",
    description: "Grant or extend Pro by 30 days.",
    plan: "pro",
    days: 30,
    destructive: false,
  },
  {
    id: "free",
    label: "Downgrade to Free",
    description: "Revoke paid access immediately (asks to confirm).",
    plan: "free",
    days: null,
    destructive: true,
  },
] as const;

export function getPlanPreset(id: PlanPresetId): PlanPreset {
  return PLAN_PRESETS.find((preset) => preset.id === id) ?? PLAN_PRESETS[0];
}

/**
 * Form values a preset writes into the assignment fields. `days` is null for
 * Free, meaning "leave the days field as it is" (it is ignored for Free).
 */
export function applyPlanPreset(id: PlanPresetId): {
  plan: PlanId;
  days: string | null;
} {
  const preset = getPlanPreset(id);
  return {
    plan: preset.plan,
    days: preset.days === null ? null : String(preset.days),
  };
}

const PLAN_RANK: Record<PlanId, number> = {
  free: 0,
  growth: 1,
  pro: 2,
};

/**
 * True when moving from `currentPlan` to `nextPlan` reduces entitlement.
 * A Free target is always treated as a revoke, even without a preview.
 */
export function isPlanDowngrade(
  currentPlan: PlanId | null | undefined,
  nextPlan: PlanId
): boolean {
  if (nextPlan === "free") return true;
  if (!currentPlan) return false;
  return PLAN_RANK[nextPlan] < PLAN_RANK[currentPlan];
}

/**
 * Whether submitting `nextPlan` needs an explicit confirmation step. Free is
 * always confirmed; paid downgrades (for example Pro -> Standard) are confirmed
 * only when the operator has previewed the current plan.
 */
export function requiresDowngradeConfirmation(
  nextPlan: PlanId,
  currentPlan: PlanId | null | undefined
): boolean {
  return isPlanDowngrade(currentPlan, nextPlan);
}

export interface AdminPlanFormValues {
  identifier: string;
  plan: PlanId;
  days: string;
  ticketRef: string;
  note: string;
}

export type AdminPlanPayloadResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; error: string };

/**
 * Validate the assignment form and build the `POST /api/admin/plans` body.
 * Emails and uids are classified the same way as the preview lookup; days
 * are only sent for paid plans and the ticket reference is normalised.
 */
export function buildAdminPlanPayload(
  input: AdminPlanFormValues
): AdminPlanPayloadResult {
  const target = classifyPreviewTarget(input.identifier);
  if (!target.ok) return { ok: false, error: target.error };

  const payload: Record<string, unknown> = {
    plan: input.plan,
    note: input.note.trim(),
  };

  if (target.target.kind === "email") {
    payload.email = target.target.value;
  } else {
    payload.uid = target.target.value;
  }

  if (input.plan !== "free") {
    const trimmedDays = input.days.trim();
    const value = /^\d+$/.test(trimmedDays) ? Number(trimmedDays) : NaN;
    if (!Number.isInteger(value) || value < 1 || value > 3_650) {
      return {
        ok: false,
        error: "Days must be a whole number between 1 and 3650.",
      };
    }
    payload.extendDays = value;
  }

  const ref = input.ticketRef.trim();
  if (ref) {
    const normalised = normaliseTicketReference(ref);
    if (!normalised) {
      return { ok: false, error: "Ticket reference must look like VX-FA6D97." };
    }
    payload.ticketRef = normalised;
  }

  return { ok: true, payload };
}
