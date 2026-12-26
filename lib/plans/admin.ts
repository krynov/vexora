import { normaliseTicketReference } from "@/lib/contact/ticket-shared";
import {
  isPlanId,
  normalizePlanId,
  parsePlanExpiry,
  sanitizeBillingProvider,
  type PlanId,
} from "./config";

/**
 * Validation for the protected admin plan endpoint. Kept pure so the exact
 * rules (uid shape, expiry, extension bounds) can be unit tested.
 */

export interface AdminPlanRequest {
  /** Target Firebase uid. Omitted when the operator supplied an email. */
  uid?: string;
  /** Target account email; resolved to a uid before writing Firestore. */
  email?: string;
  plan: PlanId;
  planExpiresAt?: number;
  extendDays?: number;
  billingProvider?: string;
  note: string;
  /** Optional contact-ticket reference tied to a manual / local transfer. */
  ticketRef?: string;
}

export type AdminPlanParseResult =
  | { ok: true; value: AdminPlanRequest }
  | { ok: false; code: string; error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parsePositiveDays(value: unknown): number | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(numeric) || !Number.isInteger(numeric) || numeric < 1 || numeric > 3_650) {
    return "invalid";
  }
  return numeric;
}

export function parseAdminPlanRequest(
  raw: unknown,
  now = Date.now()
): AdminPlanParseResult {
  const body = asRecord(raw);
  if (!body) {
    return { ok: false, code: "invalid_body", error: "Send a JSON object body." };
  }

  let rawUid = body.uid ?? body.userId ?? body.user_id;
  let rawEmail = body.email ?? body.userEmail ?? body.user_email;

  // A generic `identifier` is accepted too: anything with an @ is an email,
  // otherwise it is treated as a uid.
  const identifier = body.identifier;
  if (rawUid === undefined && rawEmail === undefined && typeof identifier === "string") {
    if (identifier.includes("@")) rawEmail = identifier;
    else rawUid = identifier;
  }

  const uid = typeof rawUid === "string" ? rawUid.trim() : "";
  const email =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (uid && email) {
    return {
      ok: false,
      code: "invalid_identifier",
      error: "Provide either a uid or an email address, not both.",
    };
  }

  let resolvedEmail: string | undefined;
  if (email) {
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return {
        ok: false,
        code: "invalid_email",
        error: "Enter a valid email address.",
      };
    }
    resolvedEmail = email;
  } else if (!uid || uid.length > 128 || uid.includes("/") || uid === "." || uid === "..") {
    return {
      ok: false,
      code: "invalid_uid",
      error: "A valid user uid or email is required (no slashes, max 128 chars).",
    };
  }

  const rawPlan = typeof body.plan === "string" ? body.plan.trim().toLowerCase() : "";
  if (!isPlanId(rawPlan)) {
    return {
      ok: false,
      code: "invalid_plan",
      error: "Plan must be one of: free, growth, pro.",
    };
  }
  const plan = normalizePlanId(rawPlan);

  const extendDays = parsePositiveDays(
    body.extendDays ?? body.extend_days ?? body.days
  );
  if (extendDays === "invalid") {
    return {
      ok: false,
      code: "invalid_extend_days",
      error: "extendDays must be a whole number between 1 and 3650.",
    };
  }

  const rawExpiry = body.planExpiresAt ?? body.expiresAt ?? body.expires_at;
  let planExpiresAt: number | undefined;
  if (rawExpiry !== undefined && rawExpiry !== null && rawExpiry !== "") {
    const parsed = parsePlanExpiry(rawExpiry);
    if (parsed === null) {
      return {
        ok: false,
        code: "invalid_expiry",
        error: "planExpiresAt must be an ISO date or epoch milliseconds.",
      };
    }
    if (plan !== "free" && parsed <= now) {
      return {
        ok: false,
        code: "expiry_in_past",
        error: "planExpiresAt must be in the future for a paid plan.",
      };
    }
    planExpiresAt = parsed;
  }

  if (extendDays !== null && planExpiresAt !== undefined) {
    return {
      ok: false,
      code: "conflicting_expiry",
      error: "Provide either extendDays or planExpiresAt, not both.",
    };
  }

  const rawProvider =
    typeof body.billingProvider === "string"
      ? body.billingProvider
      : typeof body.provider === "string"
        ? body.provider
        : undefined;
  const billingProvider =
    plan === "free" ? "none" : sanitizeBillingProvider(rawProvider, "manual");

  const note =
    typeof body.note === "string"
      ? body.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 500)
      : "";

  const rawTicketRef = body.ticketRef ?? body.ticketReference ?? body.ticket_ref;
  let ticketRef: string | undefined;
  if (rawTicketRef !== undefined && rawTicketRef !== null) {
    if (typeof rawTicketRef !== "string") {
      return {
        ok: false,
        code: "invalid_ticket_ref",
        error: "Ticket reference must look like VX-XXXXXX.",
      };
    }
    if (rawTicketRef.trim()) {
      const normalised = normaliseTicketReference(rawTicketRef);
      if (!normalised) {
        return {
          ok: false,
          code: "invalid_ticket_ref",
          error: "Ticket reference must look like VX-XXXXXX.",
        };
      }
      ticketRef = normalised;
    }
  }

  return {
    ok: true,
    value: {
      ...(resolvedEmail ? { email: resolvedEmail } : { uid }),
      plan,
      ...(planExpiresAt !== undefined ? { planExpiresAt } : {}),
      ...(extendDays !== null ? { extendDays } : {}),
      billingProvider,
      note,
      ...(ticketRef ? { ticketRef } : {}),
    },
  };
}
