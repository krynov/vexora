/**
 * Plan catalogue and pure entitlement helpers.
 *
 * This module is shared by the server (quota, API limits, webhooks, admin) and
 * the browser (pricing cards, settings). It deliberately contains no Firestore
 * or secret access so it can be imported safely from client components.
 */

export const PLAN_IDS = ["free", "growth", "pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export type PaidPlanId = Exclude<PlanId, "free">;

export const DAY_MS = 24 * 60 * 60 * 1_000;
export const PLAN_ACCESS_DAYS = 30;

export interface PlanLimits {
  /** Shared daily audits for web + Developer API, keyed by account uid. */
  auditsPerDay: number;
  /** Per-API-key burst budget. */
  apiRequestsPerMinute: number;
}

export interface PlanDefinition extends PlanLimits {
  id: PlanId;
  name: string;
  priceMonthlyUsd: number;
  priceLabel: string;
  cadence: string;
  tagline: string;
  popular: boolean;
  features: readonly string[];
}

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  free: { auditsPerDay: 2, apiRequestsPerMinute: 10 },
  growth: { auditsPerDay: 5, apiRequestsPerMinute: 30 },
  pro: { auditsPerDay: 8, apiRequestsPerMinute: 60 },
};

export const PLANS: readonly PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    priceMonthlyUsd: 0,
    priceLabel: "$0",
    cadence: "forever",
    tagline: "Try the full audit engine, no card required.",
    popular: false,
    features: [
      "All scoring categories",
      "Full multi-area deep audit breakdown",
      "Priority fixes with code snippets",
      "Real browser-rendered Lighthouse/CrUX (bring your own Google Cloud key)",
      "2 audits per day, shared across web and API",
      "Saved reports with PDF, JSON and Markdown export",
      "Shareable scorecard and badge",
    ],
    ...PLAN_LIMITS.free,
  },
  {
    id: "growth",
    name: "Standard",
    priceMonthlyUsd: 5,
    priceLabel: "$5.00",
    cadence: "/mo",
    tagline: "For builders shipping and optimizing regularly.",
    popular: true,
    features: [
      "Everything in Free",
      "Competitor head-to-head comparisons",
      "Priority queue for report generation",
      "Developer API access (30 req/min)",
      "30-day access per payment",
      "5 audits per day, shared across web and API",
      "No automatic renewal — add time whenever you pay",
    ],
    ...PLAN_LIMITS.growth,
  },
  {
    id: "pro",
    name: "Pro",
    priceMonthlyUsd: 15,
    priceLabel: "$15.00",
    cadence: "/mo",
    tagline: "Built for agencies auditing client sites at scale.",
    popular: false,
    features: [
      "Everything in Standard",
      "Bulk audit (up to 20 client URLs)",
      "CSV export for client reporting",
      "Highest-priority queue",
      "Early access to new audit modules",
      "Developer API access (60 req/min)",
      "Priority email/ticket support",
    ],
    ...PLAN_LIMITS.pro,
  },
] as const;

const PLAN_ID_SET = new Set<string>(PLAN_IDS);

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && PLAN_ID_SET.has(value.trim().toLowerCase());
}

export function normalizePlanId(value: unknown, fallback: PlanId = "free"): PlanId {
  if (typeof value !== "string") return fallback;
  const lowered = value.trim().toLowerCase();
  return PLAN_ID_SET.has(lowered) ? (lowered as PlanId) : fallback;
}

export function getPlan(id: unknown): PlanDefinition {
  const planId = normalizePlanId(id);
  return PLANS.find((plan) => plan.id === planId) ?? PLANS[0];
}

export function dailyAuditLimit(plan: unknown): number {
  return PLAN_LIMITS[normalizePlanId(plan)].auditsPerDay;
}

export function apiRateLimitForPlan(plan: unknown): number {
  return PLAN_LIMITS[normalizePlanId(plan)].apiRequestsPerMinute;
}

export type BillingProvider = string;

const BILLING_PROVIDER_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** Normalise a billing-provider label into a short Firestore-safe string. */
export function sanitizeBillingProvider(
  value: unknown,
  fallback: BillingProvider = "none"
): BillingProvider {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "_");
  if (!normalized || !BILLING_PROVIDER_PATTERN.test(normalized)) {
    return fallback;
  }
  return normalized;
}

/**
 * Convert Firestore Timestamp-like values, ISO strings and epoch milliseconds
 * into a safe epoch-millisecond number. Returns null for anything unusable.
 */
export function parsePlanExpiry(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    // Accept Unix seconds only when the value clearly predates the millisecond
    // epoch (before 2001-09-09); all normal writes use milliseconds.
    return value < 1_000_000_000_000 ? Math.round(value * 1_000) : Math.round(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed <= 0) return null;
      return parsed < 1_000_000_000_000 ? parsed * 1_000 : parsed;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  if (typeof value === "object" && value !== null) {
    const maybeTimestamp = value as {
      toMillis?: () => number;
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof maybeTimestamp.toMillis === "function") {
      try {
        const millis = maybeTimestamp.toMillis();
        return Number.isFinite(millis) && millis > 0 ? millis : null;
      } catch {
        return null;
      }
    }
    if (typeof maybeTimestamp.toDate === "function") {
      try {
        const millis = maybeTimestamp.toDate().getTime();
        return Number.isFinite(millis) && millis > 0 ? millis : null;
      } catch {
        return null;
      }
    }
    const seconds =
      typeof maybeTimestamp.seconds === "number"
        ? maybeTimestamp.seconds
        : typeof maybeTimestamp._seconds === "number"
          ? maybeTimestamp._seconds
          : null;
    if (seconds !== null && Number.isFinite(seconds) && seconds > 0) {
      return Math.round(seconds * 1_000);
    }
  }

  return null;
}

export interface StoredPlanFields {
  plan?: unknown;
  planExpiresAt?: unknown;
  billingProvider?: unknown;
}

export interface NormalizedPlanRecord {
  /** Effective plan after checking expiry and auto-downgrading paid plans. */
  plan: PlanId;
  /** Plan id exactly as stored (paid even when expired, until auto-downgraded). */
  storedPlan: PlanId;
  /** Stored expiry in epoch ms, or null. */
  planExpiresAt: number | null;
  billingProvider: BillingProvider;
  /** True when a paid plan has passed its expiry and resolves to free. */
  expired: boolean;
  /** The paid plan that expired, for callers that persist the downgrade. */
  expiredPlan: PaidPlanId | null;
}

export const DEFAULT_PLAN_RECORD: NormalizedPlanRecord = {
  plan: "free",
  storedPlan: "free",
  planExpiresAt: null,
  billingProvider: "none",
  expired: false,
  expiredPlan: null,
};

/**
 * Pure resolver used by Firestore helpers, routes and tests.
 *
 * Paid plans are active only while `planExpiresAt` is a future timestamp.
 * Paid plans without an expiry are treated as active (for example a manually
 * granted lifetime plan); expired paid plans resolve to free immediately.
 */
export function normalizePlanRecord(
  raw: StoredPlanFields | null | undefined,
  now = Date.now()
): NormalizedPlanRecord {
  const storedPlan = normalizePlanId(raw?.plan, "free");
  const planExpiresAt = parsePlanExpiry(raw?.planExpiresAt);
  const billingProvider = sanitizeBillingProvider(raw?.billingProvider, "none");

  if (storedPlan === "free") {
    return {
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider,
      expired: false,
      expiredPlan: null,
    };
  }

  if (planExpiresAt !== null && planExpiresAt <= now) {
    return {
      plan: "free",
      storedPlan,
      planExpiresAt,
      billingProvider,
      expired: true,
      expiredPlan: storedPlan,
    };
  }

  return {
    plan: storedPlan,
    storedPlan,
    planExpiresAt,
    billingProvider,
    expired: false,
    expiredPlan: null,
  };
}

export function planPeriodEnd(now: number, days = PLAN_ACCESS_DAYS): number {
  return now + Math.max(1, days) * DAY_MS;
}

/* -------------------------------------------------------------------------- */
/* Checkout / contact routing                                                 */
/* -------------------------------------------------------------------------- */

export type UpgradeMethod = "global" | "crypto" | "local";

export const UPGRADE_METHOD_LABELS: Record<UpgradeMethod, string> = {
  global: "Global checkout",
  crypto: "Crypto payment",
  local: "Local / PK transfer",
};

export interface CheckoutEnv {
  [key: string]: string | undefined;
  /** Preferred Kelviq hosted checkout URLs. */
  NEXT_PUBLIC_KELVIQ_STANDARD_URL?: string;
  NEXT_PUBLIC_KELVIQ_PRO_URL?: string;
  /** Legacy Lemon Squeezy checkout URLs kept as a fallback. */
  NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL?: string;
  NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL?: string;
  NEXT_PUBLIC_CRYPTO_GROWTH_URL?: string;
  NEXT_PUBLIC_CRYPTO_PRO_URL?: string;
}

export interface CheckoutLinks {
  plan: PaidPlanId;
  /** Primary "Upgrade now" — Kelviq when configured, legacy Lemon Squeezy fallback, else contact. */
  primaryHref: string;
  primaryExternal: boolean;
  /** Configured crypto checkout URL only; null hides the crypto button. */
  cryptoHref: string | null;
  /** Manual local / PK transfer request through /contact. */
  localHref: string;
}

/** Return a safe http(s) URL, or null when unset/unsafe. */
export function safeCheckoutUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function contactUpgradeHref(
  plan: PlanId,
  method?: UpgradeMethod
): string {
  const params = new URLSearchParams({ topic: "upgrade", plan });
  if (method) params.set("method", method);
  return `/contact?${params.toString()}`;
}

export function getCheckoutLinks(
  plan: PaidPlanId,
  env: CheckoutEnv = process.env
): CheckoutLinks {
  const globalUrl =
    plan === "growth"
      ? safeCheckoutUrl(env.NEXT_PUBLIC_KELVIQ_STANDARD_URL) ??
        safeCheckoutUrl(env.NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL)
      : safeCheckoutUrl(env.NEXT_PUBLIC_KELVIQ_PRO_URL) ??
        safeCheckoutUrl(env.NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL);
  const cryptoUrl = safeCheckoutUrl(
    plan === "growth"
      ? env.NEXT_PUBLIC_CRYPTO_GROWTH_URL
      : env.NEXT_PUBLIC_CRYPTO_PRO_URL
  );

  return {
    plan,
    primaryHref: globalUrl ?? contactUpgradeHref(plan, "global"),
    primaryExternal: globalUrl !== null,
    cryptoHref: cryptoUrl,
    localHref: contactUpgradeHref(plan, "local"),
  };
}
