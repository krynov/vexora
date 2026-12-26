import { normaliseTicketReference } from "@/lib/contact/ticket-shared";

/**
 * Ticket -> plan handoff links.
 *
 * `/admin/tickets` links each ticket to `/admin/plans` with the sender's email
 * (when stored) and the ticket reference, so the assignment form opens with
 * those fields prefilled. Pure and client-safe.
 */

export const PLAN_HANDOFF_PATH = "/admin/plans";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PlanHandoffInput {
  email?: string | null;
  uid?: string | null;
  ticketRef?: string | null;
}

function validEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : "";
}

function validUid(value: unknown): string {
  if (typeof value !== "string") return "";
  const uid = value.trim();
  if (
    !uid ||
    uid.length > 128 ||
    uid.includes("/") ||
    uid === "." ||
    uid === ".."
  ) {
    return "";
  }
  return uid;
}

/** Build `/admin/plans?email=...&ticketRef=VX-XXXXXX` (dropping invalid parts). */
export function buildPlanHandoffHref(input: PlanHandoffInput): string {
  const params = new URLSearchParams();
  const email = validEmail(input.email);
  const uid = validUid(input.uid);
  if (email) params.set("email", email);
  else if (uid) params.set("uid", uid);

  const ticketRef = normaliseTicketReference(input.ticketRef ?? "");
  if (ticketRef) params.set("ticketRef", ticketRef);

  const query = params.toString();
  return query ? `${PLAN_HANDOFF_PATH}?${query}` : PLAN_HANDOFF_PATH;
}

export interface PlanHandoffParams {
  /** Prefill for the "User uid or email" field ("" when absent/invalid). */
  identifier: string;
  /** Normalised ticket reference ("" when absent/invalid). */
  ticketRef: string;
  hasIdentifier: boolean;
  hasTicketRef: boolean;
}

/**
 * Read handoff prefill values from a query string or `URLSearchParams`.
 * Accepts `email`, `uid` or a generic `identifier` (email if it contains @).
 */
export function readPlanHandoffParams(
  search: string | { get(name: string): string | null }
): PlanHandoffParams {
  let params: { get(name: string): string | null };
  if (typeof search === "string") {
    params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  } else {
    params = search;
  }

  const email = validEmail(params.get("email"));
  const uid = validUid(params.get("uid"));
  let identifier = email || uid;

  if (!identifier) {
    const raw = (params.get("identifier") ?? "").trim();
    if (raw.includes("@")) {
      identifier = validEmail(raw);
    } else {
      identifier = validUid(raw);
    }
  }

  const ticketRef = normaliseTicketReference(params.get("ticketRef")) ?? "";
  return {
    identifier,
    ticketRef,
    hasIdentifier: identifier !== "",
    hasTicketRef: ticketRef !== "",
  };
}
