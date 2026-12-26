import { sanitizeSingleLine } from "@/lib/contact/message";

/**
 * Shared, dependency-free ticket helpers used by the public tracker page and
 * the server-side ticket endpoints. Nothing here touches Firestore or env, so
 * the tracking page can import it without pulling server code into the client.
 */

export const TICKET_STATUSES = ["Received", "In Progress", "Replied"] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** References are minted by `createContactReference()` as `VX-` + 6 hex chars. */
export const TICKET_REFERENCE_PATTERN = /^VX-[0-9A-F]{6}$/;

export const ADMIN_NOTE_MAX_LENGTH = 320;

/**
 * Public view of a ticket returned by `/api/contact/track`. Deliberately
 * excludes the sender's name, email, topic and message summary.
 */
export interface PublicTicket {
  referenceId: string;
  status: TicketStatus;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** ISO 8601 timestamp. */
  updatedAt: string;
  adminNote?: string;
}

export function isTicketStatus(value: unknown): value is TicketStatus {
  return (
    typeof value === "string" && (TICKET_STATUSES as readonly string[]).includes(value)
  );
}

/** Validate an API payload and keep only the public ticket fields. */
export function parsePublicTicket(value: unknown): PublicTicket | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;

  const referenceId = normaliseTicketReference(data.referenceId);
  if (!referenceId || !isTicketStatus(data.status)) return null;
  if (typeof data.createdAt !== "string" || typeof data.updatedAt !== "string") {
    return null;
  }
  if (
    Number.isNaN(Date.parse(data.createdAt)) ||
    Number.isNaN(Date.parse(data.updatedAt))
  ) {
    return null;
  }

  const ticket: PublicTicket = {
    referenceId,
    status: data.status,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
  if (typeof data.adminNote === "string" && data.adminNote) {
    ticket.adminNote = data.adminNote;
  }
  return ticket;
}

/** Admin-only view of a ticket returned by `/api/contact/track?all=true`. */
export interface AdminTicket extends PublicTicket {
  /** Sender email stored for the plan handoff ("" when unknown/legacy). */
  email: string;
}

const ADMIN_TICKET_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validate an admin list row: a public ticket plus its optional sender email. */
export function parseAdminTicket(value: unknown): AdminTicket | null {
  const ticket = parsePublicTicket(value);
  if (!ticket) return null;
  const raw = (value as Record<string, unknown>).email;
  const normalised = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  const email =
    normalised.length > 0 &&
    normalised.length <= 254 &&
    ADMIN_TICKET_EMAIL_PATTERN.test(normalised)
      ? normalised
      : "";
  return { ...ticket, email };
}

const STATUS_BY_KEY = new Map<string, TicketStatus>(
  TICKET_STATUSES.map((status) => [status.toLowerCase(), status])
);

/** Accept a status in any casing / spacing, e.g. `in progress` or `Replied`. */
export function parseTicketStatus(value: unknown): TicketStatus | null {
  if (typeof value !== "string") return null;
  const key = value.trim().replace(/\s+/g, " ").toLowerCase();
  return STATUS_BY_KEY.get(key) ?? null;
}

/** Trim and upper-case a user-supplied reference; null when it is malformed. */
export function normaliseTicketReference(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const reference = value.trim().toUpperCase();
  return TICKET_REFERENCE_PATTERN.test(reference) ? reference : null;
}

export interface TicketUpdateValue {
  status: TicketStatus;
  /**
   * `undefined` keeps the existing note, `""` clears it, any other string
   * replaces it. Always sanitised to a single line within the length cap.
   */
  adminNote?: string;
}

export type TicketUpdateResult =
  | { ok: true; value: TicketUpdateValue }
  | { ok: false; error: string };

/** Validate the JSON body of `PATCH /api/contact/track`. */
export function parseTicketUpdate(raw: Record<string, unknown>): TicketUpdateResult {
  const status = parseTicketStatus(raw.status);
  if (!status) {
    return {
      ok: false,
      error: "Status must be one of: Received, In Progress, Replied.",
    };
  }

  if (!("note" in raw) && !("adminNote" in raw)) {
    return { ok: true, value: { status } };
  }

  const rawNote = "note" in raw ? raw.note : raw.adminNote;
  if (rawNote === null) {
    return { ok: true, value: { status, adminNote: "" } };
  }
  if (typeof rawNote !== "string") {
    return { ok: false, error: "The public note must be text." };
  }
  if (rawNote.trim().length > ADMIN_NOTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Keep the public note under ${ADMIN_NOTE_MAX_LENGTH} characters.`,
    };
  }

  return {
    ok: true,
    value: { status, adminNote: sanitizeSingleLine(rawNote, ADMIN_NOTE_MAX_LENGTH) },
  };
}
