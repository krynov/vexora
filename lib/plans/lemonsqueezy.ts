import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  isPlanId,
  normalizePlanId,
  parsePlanExpiry,
  PLAN_ACCESS_DAYS,
  DAY_MS,
  type PaidPlanId,
  type PlanId,
} from "./config";

/**
 * Lemon Squeezy webhook helpers.
 *
 * Verification uses the exact raw request body and the HMAC-SHA256 signature
 * from `X-Signature` (hex digest keyed by the webhook signing secret). Payload
 * parsing is pure so it can be unit tested without network or Firestore.
 */

export interface LemonWebhookEnv {
  [key: string]: string | undefined;
  LEMONSQUEEZY_WEBHOOK_SECRET?: string;
  LEMON_SQUEEZY_WEBHOOK_SECRET?: string;
  LEMONSQUEEZY_GROWTH_VARIANT_ID?: string;
  LEMONSQUEEZY_PRO_VARIANT_ID?: string;
}

export function readLemonWebhookSecret(env: LemonWebhookEnv = process.env): string {

  return (
    env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim() ||
    env.LEMON_SQUEEZY_WEBHOOK_SECRET?.trim() ||
    ""
  );
}

export function signLemonWebhook(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/** Constant-time HMAC verification of the `X-Signature` header. */
export function verifyLemonSignature(
  rawBody: string,
  signature: string | null | undefined,
  secret: string
): boolean {
  const configured = secret.trim();
  if (!configured || !signature) return false;
  const normalized = signature.trim().replace(/^sha256=/i, "");
  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;

  try {
    const expected = createHmac("sha256", configured).update(rawBody, "utf8").digest();
    const provided = Buffer.from(normalized, "hex");
    if (expected.length !== provided.length) return false;
    return timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function nonEmptyString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function customDataFor(payload: Record<string, unknown>): Record<string, unknown> {
  const meta = asRecord(payload.meta);
  const data = asRecord(payload.data);
  const attributes = asRecord(data?.attributes);
  const sources = [meta?.custom_data, attributes?.custom_data];
  const merged: Record<string, unknown> = {};
  for (const source of sources) {
    const parsed = asRecord(parseMaybeJson(source));
    if (parsed) Object.assign(merged, parsed);
  }
  return merged;
}

export function extractLemonUid(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) return "";
  const meta = asRecord(root.meta);
  const custom = customDataFor(root);
  const candidates = [
    custom.uid,
    custom.user_id,
    custom.userId,
    meta?.uid,
    root.uid,
  ];
  for (const candidate of candidates) {
    const value = nonEmptyString(candidate);
    if (value) return value.slice(0, 256);
  }
  return "";
}

function extractVariantId(payload: Record<string, unknown>): string {
  const data = asRecord(payload.data);
  const attributes = asRecord(data?.attributes);
  if (!attributes) return "";
  const firstSubscription = asRecord(attributes.first_subscription_item);
  const firstOrder = asRecord(attributes.first_order_item);
  const candidates = [
    attributes.variant_id,
    firstSubscription?.variant_id,
    firstOrder?.variant_id,
    customDataFor(payload).variant_id,
  ];
  for (const candidate of candidates) {
    const value = nonEmptyString(candidate);
    if (value) return value;
  }
  return "";
}

function planFromEnvVariant(
  payload: Record<string, unknown>,
  env: LemonWebhookEnv
): PaidPlanId | null {
  const variantId = extractVariantId(payload);
  if (variantId) {
    const growth = env.LEMONSQUEEZY_GROWTH_VARIANT_ID?.trim();
    const pro = env.LEMONSQUEEZY_PRO_VARIANT_ID?.trim();
    if (growth && variantId === growth) return "growth";
    if (pro && variantId === pro) return "pro";
  }

  const data = asRecord(payload.data);
  const attributes = asRecord(data?.attributes);
  if (!attributes) return null;
  const firstSubscription = asRecord(attributes.first_subscription_item);
  const firstOrder = asRecord(attributes.first_order_item);
  const names = [
    attributes.product_name,
    attributes.variant_name,
    firstSubscription?.product_name,
    firstSubscription?.variant_name,
    firstOrder?.product_name,
    firstOrder?.variant_name,
  ]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.toLowerCase());

  for (const name of names) {
    if (/\bpro\b/.test(name)) return "pro";
    if (/\b(growth|standard)\b/.test(name)) return "growth";
  }
  return null;
}

function resolvePlan(payload: Record<string, unknown>, env: LemonWebhookEnv): PlanId | null {
  const custom = customDataFor(payload);
  const explicit = custom.plan ?? custom.tier;
  if (typeof explicit === "string" && isPlanId(explicit)) {
    return normalizePlanId(explicit);
  }
  return planFromEnvVariant(payload, env);
}

function resolveEventIdFromPayload(payload: Record<string, unknown>): string {
  const meta = asRecord(payload.meta);
  const candidates = [meta?.event_id, meta?.eventId, payload.event_id];
  for (const candidate of candidates) {
    const value = nonEmptyString(candidate);
    if (value) return value;
  }
  return "";
}

/**
 * Resolve the Lemon Squeezy event ID from headers/body. Falls back to a
 * deterministic body hash so repeated deliveries are still deduplicated.
 */
export function resolveLemonEventId(
  rawBody: string,
  payload: unknown,
  headerEventId?: string | null
): string {
  const fromHeader = nonEmptyString(headerEventId);
  if (fromHeader && fromHeader.length <= 256) return fromHeader;

  const root = asRecord(payload);
  if (root) {
    const fromBody = resolveEventIdFromPayload(root);
    if (fromBody) return fromBody.slice(0, 256);
  }

  return `sha256:${createHash("sha256").update(rawBody, "utf8").digest("hex")}`;
}

export type LemonWebhookParseResult =
  | {
      kind: "entitlement";
      eventName: string;
      uid: string;
      plan: PlanId;
      planExpiresAt: number | null;
    }
  | { kind: "ignore"; eventName: string; reason: string }
  | { kind: "error"; eventName: string; status: 400 | 422; code: string; error: string };

const PAID_EVENTS = new Set([
  "subscription_created",
  "subscription_updated",
  "subscription_resumed",
  "subscription_unpaused",
  "subscription_renewed",
  "subscription_cancelled",
  "subscription_canceled",
  "subscription_expired",
  "subscription_paused",
  "order_created",
  "order_refunded",
]);

/**
 * Map a verified Lemon Squeezy payload to an entitlement change.
 *
 * - active/trial/past-due subscription -> paid plan until renews_at/ends_at
 * - cancelled before period end -> paid plan until ends_at, then free
 * - expired/paused/refunded -> free immediately
 * - one-time order -> paid plan for 30 days per payment
 * - unrelated events -> ignored (200) so Lemon Squeezy stops retrying
 */
export function parseLemonWebhook(
  payload: unknown,
  now = Date.now(),
  env: LemonWebhookEnv = process.env
): LemonWebhookParseResult {
  const root = asRecord(payload);
  if (!root) {
    return {
      kind: "error",
      eventName: "",
      status: 400,
      code: "invalid_payload",
      error: "Webhook payload must be a JSON object.",
    };
  }

  const meta = asRecord(root.meta);
  const data = asRecord(root.data);
  const attributes = asRecord(data?.attributes);
  const eventName = nonEmptyString(meta?.event_name || root.event_name).toLowerCase();

  const known = Boolean(eventName) && PAID_EVENTS.has(eventName);
  if (!known) {
    return {
      kind: "ignore",
      eventName,
      reason: eventName ? "unsupported_event" : "missing_event_name",
    };
  }

  const uid = extractLemonUid(root);
  if (!uid) {
    return {
      kind: "error",
      eventName,
      status: 400,
      code: "missing_uid",
      error: "Webhook payload is missing the account uid in custom_data.",
    };
  }

  const status = nonEmptyString(attributes?.status).toLowerCase();
  const endsAt = parsePlanExpiry(attributes?.ends_at);
  const renewsAt = parsePlanExpiry(attributes?.renews_at);
  const trialEndsAt = parsePlanExpiry(attributes?.trial_ends_at);
  const currentPeriodEnd = parsePlanExpiry(attributes?.current_period_end);

  const downgradeEvent =
    eventName === "subscription_expired" ||
    eventName === "subscription_paused" ||
    eventName === "order_refunded" ||
    status === "expired" ||
    status === "unpaid" ||
    status === "paused" ||
    status === "void" ||
    status === "refunded";

  if (downgradeEvent) {
    return {
      kind: "entitlement",
      eventName,
      uid,
      plan: "free",
      planExpiresAt: null,
    };
  }

  const plan = resolvePlan(root, env);

  const cancelled =
    eventName === "subscription_cancelled" ||
    eventName === "subscription_canceled" ||
    status === "cancelled" ||
    status === "canceled";

  if (cancelled) {
    if (plan && plan !== "free" && endsAt !== null && endsAt > now) {
      return {
        kind: "entitlement",
        eventName,
        uid,
        plan,
        planExpiresAt: endsAt,
      };
    }
    return {
      kind: "entitlement",
      eventName,
      uid,
      plan: "free",
      planExpiresAt: null,
    };
  }

  if (!plan) {
    return {
      kind: "error",
      eventName,
      status: 422,
      code: "missing_plan",
      error:
        "Webhook payload has no Standard/Pro plan. Set custom_data.plan or the Lemon Squeezy variant IDs.",
    };
  }
  if (plan === "free") {
    return { kind: "entitlement", eventName, uid, plan: "free", planExpiresAt: null };
  }

  if (eventName === "order_created") {
    return {
      kind: "entitlement",
      eventName,
      uid,
      plan,
      planExpiresAt: now + PLAN_ACCESS_DAYS * DAY_MS,
    };
  }

  const candidates = [renewsAt, endsAt, currentPeriodEnd, trialEndsAt].filter(
    (value): value is number => value !== null && value > now
  );
  const planExpiresAt =
    candidates.length > 0 ? Math.max(...candidates) : now + PLAN_ACCESS_DAYS * DAY_MS;

  return {
    kind: "entitlement",
    eventName,
    uid,
    plan,
    planExpiresAt,
  };
}
