import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  DAY_MS,
  PLAN_ACCESS_DAYS,
  parsePlanExpiry,
  type PlanId,
} from "./config";

/**
 * Kelviq webhook helpers.
 *
 * Signature verification follows Kelviq's documented scheme: the signed
 * payload is `${webhook-id}.${webhook-timestamp}.${rawBody}`, keyed by the
 * endpoint secret and carried in `webhook-signature` as `v1,{hex}`. The raw
 * request body is verified before any JSON parsing. Parsing is pure so the
 * mapping can be unit tested without network or Firestore.
 */

export const KELVIQ_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface KelviqWebhookEnv {
  [key: string]: string | undefined;
  KELVIQ_WEBHOOK_SECRET?: string;
}

export function readKelviqWebhookSecret(env: KelviqWebhookEnv = process.env): string {
  return env.KELVIQ_WEBHOOK_SECRET?.trim() || "";
}

export function signKelviqWebhook(
  webhookId: string,
  timestamp: string | number,
  rawBody: string,
  secret: string
): string {
  return createHmac("sha256", secret)
    .update(`${webhookId}.${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
}

export interface KelviqSignatureHeaders {
  id?: string | null;
  timestamp?: string | null;
  signature?: string | null;
}

/**
 * Constant-time verification of the Kelviq signature headers.
 *
 * Rejects missing headers, non-numeric timestamps, timestamps outside the
 * replay window (default 300 seconds) and malformed `v1,{hex}` signatures.
 */
export function verifyKelviqSignature(
  rawBody: string,
  headers: KelviqSignatureHeaders,
  secret: string,
  options: { now?: number; toleranceSeconds?: number } = {}
): boolean {
  const configured = secret.trim();
  if (!configured) return false;

  const id = headers.id?.trim() ?? "";
  const timestamp = headers.timestamp?.trim() ?? "";
  const signatureHeader = headers.signature?.trim() ?? "";
  if (!id || !timestamp || !signatureHeader) return false;
  if (!/^\d{1,20}$/.test(timestamp)) return false;

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) return false;
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1_000);
  const tolerance = options.toleranceSeconds ?? KELVIQ_SIGNATURE_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - timestampSeconds) > tolerance) return false;

  let expected: Buffer;
  try {
    expected = createHmac("sha256", configured)
      .update(`${id}.${timestamp}.${rawBody}`, "utf8")
      .digest();
  } catch {
    return false;
  }

  // Standard webhooks-style headers may carry several space-separated
  // signatures; accept any valid `v1` hex digest.
  for (const token of signatureHeader.split(/\s+/)) {
    const comma = token.indexOf(",");
    if (comma <= 0) continue;
    const version = token.slice(0, comma).trim().toLowerCase();
    if (version !== "v1") continue;
    const hex = token.slice(comma + 1).trim();
    if (!/^[a-f0-9]{64}$/i.test(hex)) continue;
    const provided = Buffer.from(hex, "hex");
    if (provided.length === expected.length && timingSafeEqual(expected, provided)) {
      return true;
    }
  }
  return false;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function nonEmptyString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

/**
 * Resolve the Kelviq event ID from the `webhook-id` header, then the payload
 * `id`. Falls back to a deterministic body hash so retries are still
 * deduplicated when no event ID exists.
 */
export function resolveKelviqEventId(
  rawBody: string,
  payload: unknown,
  headerEventId?: string | null
): string {
  const fromHeader = nonEmptyString(headerEventId);
  if (fromHeader && fromHeader.length <= 256) return fromHeader;

  const root = asRecord(payload);
  const fromBody = nonEmptyString(root?.id);
  if (fromBody) return fromBody.slice(0, 256);

  return `sha256:${createHash("sha256").update(rawBody, "utf8").digest("hex")}`;
}

function customerRecord(root: Record<string, unknown>): Record<string, unknown> | null {
  const data = asRecord(root.data);
  const object = asRecord(data?.object);
  return asRecord(object?.customer) ?? asRecord(data?.customer);
}

const UID_KEYS = [
  "uid",
  "firebase_uid",
  "firebaseUid",
  "user_id",
  "userId",
] as const;

function firstStringFromKeys(
  record: Record<string, unknown> | null,
  keys: readonly string[]
): string {
  if (!record) return "";
  for (const key of keys) {
    const value = nonEmptyString(record[key]);
    if (value) return value;
  }
  return "";
}

/**
 * Extract the Firebase uid from metadata, custom fields, or the Kelviq
 * client-defined customer ID (`customer.customer_id`). Kelviq's own internal
 * customer UUID is never used.
 */
export function extractKelviqUid(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) return "";
  const data = asRecord(root.data);
  const object = asRecord(data?.object);
  const customer = customerRecord(root);
  const metadata = asRecord(object?.metadata);
  const dataMetadata = asRecord(data?.metadata);
  const rootMetadata = asRecord(root.metadata);
  const customerMetadata = asRecord(customer?.metadata);
  const customFields = asRecord(object?.custom_fields_data);

  const candidates = [
    firstStringFromKeys(metadata, UID_KEYS),
    firstStringFromKeys(dataMetadata, UID_KEYS),
    firstStringFromKeys(rootMetadata, UID_KEYS),
    firstStringFromKeys(customerMetadata, UID_KEYS),
    firstStringFromKeys(customFields, UID_KEYS),
    nonEmptyString(customer?.customer_id),
    nonEmptyString(customer?.customerId),
  ];
  for (const candidate of candidates) {
    if (candidate) return candidate.slice(0, 256);
  }
  return "";
}

/** Extract the buyer email for Firebase Auth lookup when no uid is present. */
export function extractKelviqEmail(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) return "";
  const data = asRecord(root.data);
  const object = asRecord(data?.object);
  const customer = customerRecord(root);
  const candidates = [
    nonEmptyString(customer?.email),
    nonEmptyString(object?.email),
    nonEmptyString(object?.customer_email),
  ];
  for (const candidate of candidates) {
    if (candidate) return candidate.toLowerCase().slice(0, 254);
  }
  return "";
}

function planFromText(value: unknown): PlanId | null {
  const text = nonEmptyString(value).toLowerCase();
  if (!text) return null;
  if (text === "free") return "free";
  // Normalise identifiers/names such as "standard-monthly" or "Vexora Pro".
  const words = text.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/);
  if (words.includes("pro")) return "pro";
  if (words.includes("standard") || words.includes("growth")) return "growth";
  return null;
}

function resolvePlan(root: Record<string, unknown>): PlanId | null {
  const data = asRecord(root.data);
  const object = asRecord(data?.object);
  if (!object) return null;
  const dataMetadata = asRecord(data?.metadata);
  const metadata = asRecord(object.metadata);
  const rootMetadata = asRecord(root.metadata);
  const plan = asRecord(object.plan);
  const product = asRecord(object.product);
  const customFields = asRecord(object.custom_fields_data);

  const explicit = [
    metadata?.plan,
    metadata?.tier,
    dataMetadata?.plan,
    dataMetadata?.tier,
    rootMetadata?.plan,
    rootMetadata?.tier,
    customFields?.plan,
    customFields?.tier,
  ];
  for (const candidate of explicit) {
    const resolved = planFromText(candidate);
    if (resolved) return resolved;
  }

  const candidates = [
    asRecord(plan)?.identifier,
    asRecord(plan)?.name,
    plan,
    object.plan_identifier,
    asRecord(product)?.name,
    product,
  ];
  for (const candidate of candidates) {
    const resolved = planFromText(candidate);
    if (resolved) return resolved;
  }
  return null;
}

export type KelviqWebhookParseResult =
  | { kind: "test"; eventName: string }
  | {
      kind: "entitlement";
      eventName: string;
      uid: string;
      email: string;
      plan: PlanId;
      planExpiresAt: number | null;
    }
  | { kind: "ignore"; eventName: string; reason: string }
  | { kind: "error"; eventName: string; status: 400 | 422; code: string; error: string };

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.updated",
  "subscription.resumed",
  "subscription.plan_changed",
  "subscription.paused",
  "subscription.cancelled",
  "subscription.trial_will_end",
]);

const ORDER_EVENTS = new Set(["order.created", "order.updated", "order.refunded"]);

const DOWNGRADE_STATUSES = new Set([
  "paused",
  "canceled",
  "cancelled",
  "expired",
  "incomplete_expired",
  "unpaid",
]);

const PENDING_PAYMENT_STATUSES = new Set(["past_due", "incomplete"]);

const CANCELLED_EVENT_NAMES = new Set(["subscription.cancelled", "subscription.paused"]);

/**
 * Map a verified Kelviq event to an entitlement change.
 *
 * - `test: true` deliveries return `kind: "test"` so the caller can reply 200
 *   without side effects or idempotency writes.
 * - Subscription active/trialing events grant the plan until `end_date` (when
 *   scheduled/final) or the latest future billing/trial date, defaulting to a
 *   30-day window.
 * - `subscription.paused`, `subscription.cancelled` past its end date, and
 *   cancelled/expired statuses return Free immediately; a cancellation with a
 *   future `end_date` keeps the plan until that date.
 * - `subscription.trial_will_end` keeps the plan through the future trial or
 *   billing date (defaults to a 30-day window when no date is supplied).
 * - `past_due` / `incomplete` updates are ignored (keep existing access), and
 *   `superseded` old-subscription updates are ignored after plan changes.
 * - One-time orders with no `subscription_id` and a COMPLETE status grant 30
 *   days; full `order.refunded` returns Free, partial refunds are ignored.
 * - Other event types return `kind: "ignore"` (200) so Kelviq stops retrying.
 */
export function parseKelviqWebhook(
  payload: unknown,
  now = Date.now()
): KelviqWebhookParseResult {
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

  const eventName = nonEmptyString(root.type).toLowerCase();
  if (root.test === true) {
    return { kind: "test", eventName };
  }

  const isSubscription = SUBSCRIPTION_EVENTS.has(eventName);
  const isOrder = ORDER_EVENTS.has(eventName);
  if (!isSubscription && !isOrder) {
    return {
      kind: "ignore",
      eventName,
      reason: eventName ? "unsupported_event" : "missing_event_name",
    };
  }

  const data = asRecord(root.data);
  const object = asRecord(data?.object);
  if (!object) {
    return {
      kind: "error",
      eventName,
      status: 400,
      code: "invalid_payload",
      error: "Webhook payload is missing data.object.",
    };
  }

  const uid = extractKelviqUid(root);
  const email = extractKelviqEmail(root);
  if (!uid && !email) {
    return {
      kind: "error",
      eventName,
      status: 400,
      code: "missing_uid",
      error:
        "Webhook payload is missing a Firebase uid (metadata.uid or customer.customer_id) and customer email.",
    };
  }

  const entitlement = (
    plan: PlanId,
    planExpiresAt: number | null
  ): KelviqWebhookParseResult => ({
    kind: "entitlement",
    eventName,
    uid,
    email,
    plan,
    planExpiresAt,
  });

  const status = nonEmptyString(object.status).toLowerCase();

  if (isOrder) {
    if (status === "partial_refund") {
      return { kind: "ignore", eventName, reason: "partial_refund" };
    }
    if (eventName === "order.refunded" || status === "refunded") {
      return entitlement("free", null);
    }

    if (nonEmptyString(object.subscription_id)) {
      return { kind: "ignore", eventName, reason: "subscription_order" };
    }
    if (status && status !== "complete" && status !== "paid") {
      return { kind: "ignore", eventName, reason: "order_not_complete" };
    }

    const plan = resolvePlan(root);
    if (!plan) {
      return {
        kind: "error",
        eventName,
        status: 422,
        code: "missing_plan",
        error:
          "Webhook payload has no Standard/Pro plan. Set metadata.plan or the Kelviq plan identifier/name.",
      };
    }
    if (plan === "free") return entitlement("free", null);
    return entitlement(plan, now + PLAN_ACCESS_DAYS * DAY_MS);
  }

  const plan = resolvePlan(root);
  const endDate = parsePlanExpiry(object.end_date);
  const periodEnd = parsePlanExpiry(object.billing_period_end_time);
  const trialEnd = parsePlanExpiry(object.trial_end);
  const currentPeriodEnd = parsePlanExpiry(object.current_period_end);

  const keepUntilEndOrFree = (): KelviqWebhookParseResult => {
    if (plan && plan !== "free" && endDate !== null && endDate > now) {
      return entitlement(plan, endDate);
    }
    return entitlement("free", null);
  };

  if (eventName === "subscription.paused") {
    return entitlement("free", null);
  }
  if (CANCELLED_EVENT_NAMES.has(eventName) || status === "cancelled" || status === "canceled") {
    return keepUntilEndOrFree();
  }
  if (DOWNGRADE_STATUSES.has(status)) {
    return entitlement("free", null);
  }
  if (PENDING_PAYMENT_STATUSES.has(status)) {
    return { kind: "ignore", eventName, reason: "payment_pending" };
  }
  if (status === "superseded") {
    return { kind: "ignore", eventName, reason: "superseded_subscription" };
  }

  if (!plan) {
    return {
      kind: "error",
      eventName,
      status: 422,
      code: "missing_plan",
      error:
        "Webhook payload has no Standard/Pro plan. Set metadata.plan or the Kelviq plan identifier/name.",
    };
  }
  if (plan === "free") return entitlement("free", null);

  if (endDate !== null && endDate > now) {
    return entitlement(plan, endDate);
  }

  const candidates = [periodEnd, trialEnd, currentPeriodEnd].filter(
    (value): value is number => value !== null && value > now
  );
  const planExpiresAt =
    candidates.length > 0 ? Math.max(...candidates) : now + PLAN_ACCESS_DAYS * DAY_MS;
  return entitlement(plan, planExpiresAt);
}
