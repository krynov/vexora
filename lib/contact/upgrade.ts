import {
  getPlan,
  isPlanId,
  normalizePlanId,
  UPGRADE_METHOD_LABELS,
  type PaidPlanId,
  type PlanId,
  type UpgradeMethod,
} from "@/lib/plans/config";

/**
 * Query helpers for the manual upgrade rail:
 * `/contact?topic=upgrade&plan=growth&method=crypto|local`.
 */

export interface ContactUpgradeContext {
  plan: PaidPlanId;
  planName: string;
  priceLabel: string;
  auditsPerDay: number;
  method: UpgradeMethod;
  methodLabel: string;
  defaultMessage: string;
}

function pick(
  params: Record<string, string | string[] | undefined>,
  key: string
): string {
  const value = params[key];
  if (Array.isArray(value)) return (value[0] ?? "").trim();
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeUpgradeMethod(value: unknown): UpgradeMethod {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (normalized === "crypto") return "crypto";
  if (
    normalized === "local" ||
    normalized === "other" ||
    normalized === "pk" ||
    normalized === "bank" ||
    normalized === "transfer"
  ) {
    return "local";
  }
  return "global";
}

export function initialContactTopic(
  params: Record<string, string | string[] | undefined>
): "upgrade" | "pro" | undefined {
  const raw = pick(params, "topic").toLowerCase();
  return raw === "upgrade" || raw === "pro" ? raw : undefined;
}

export function parseContactUpgradeQuery(
  params: Record<string, string | string[] | undefined>
): ContactUpgradeContext | null {
  const topic = pick(params, "topic").toLowerCase();
  const rawPlan = pick(params, "plan").toLowerCase();
  if (topic !== "upgrade" && !rawPlan) return null;
  if (!rawPlan || !isPlanId(rawPlan)) return null;

  const planId: PlanId = normalizePlanId(rawPlan);
  if (planId === "free") return null;
  const plan: PaidPlanId = planId;
  const definition = getPlan(plan);

  const method = normalizeUpgradeMethod(pick(params, "method"));
  const methodLine =
    method === "crypto"
      ? "I'd like to pay with crypto."
      : method === "local"
        ? "I'd like to arrange a local / PK transfer."
        : "I'd like help completing the global checkout.";

  return {
    plan,
    planName: definition.name,
    priceLabel: definition.priceLabel,
    auditsPerDay: definition.auditsPerDay,
    method,
    methodLabel: UPGRADE_METHOD_LABELS[method],
    defaultMessage: `Hi Vexora team,\n\nI'd like to upgrade to the ${definition.name} plan (${definition.priceLabel}/mo, ${definition.auditsPerDay} audits/day). ${methodLine}\n\nPlease send the next steps and attach the upgrade to my account.\n\nThanks!`,
  };
}
