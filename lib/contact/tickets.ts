import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  isTicketStatus,
  normaliseTicketReference,
  type PublicTicket,
  type TicketStatus,
} from "@/lib/contact/ticket-shared";

export {
  readAdminApiKey,
  verifyAdminBearer,
} from "@/lib/admin/auth";

/**
 * Contact ticket storage (Firestore, Admin SDK only).
 *
 * Layout: `contactTickets/{referenceId}` — one document per delivered contact
 * message. Documents are written and read only by the server; `firestore.rules`
 * denies all browser access, and the public endpoint returns the stripped
 * `PublicTicket` view (no email, name or message body).
 *
 * Firestore rejects `undefined`, so every field is always written explicitly.
 */

export * from "@/lib/contact/ticket-shared";

export const CONTACT_TICKETS_COLLECTION = "contactTickets";
export const TICKET_SUMMARY_MAX_LENGTH = 160;
const TICKET_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ContactTicketRecord {
  referenceId: string;
  status: TicketStatus;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Epoch milliseconds. */
  updatedAt: number;
  /** Contact topic id, e.g. `bug`. */
  topic: string;
  /** Human-readable topic, e.g. `Bug report`. */
  topicLabel: string;
  /**
   * Short, non-sensitive excerpt of the message kept for server-side context.
   * Never returned by the public status API.
   */
  summary: string;
  /** Public admin note; empty string when none. */
  adminNote: string;
  /**
   * Sender email used only for the admin ticket -> plan handoff. Never
   * returned by the public tracker; "" for legacy or malformed records.
   */
  email: string;
}

export interface NewTicketInput {
  referenceId: string;
  topic: string;
  topicLabel: string;
  message: string;
  /** Sender email from the validated contact form (optional). */
  email?: string;
  /** Injectable clock for tests; defaults to `Date.now()`. */
  now?: number;
}

/** Normalise a sender email for storage; returns "" when it isn't valid. */
export function normaliseTicketEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !TICKET_EMAIL_PATTERN.test(email)) return "";
  return email;
}

export interface TicketPatch {
  status: TicketStatus;
  /** Omit to keep the stored note; `""` clears it. */
  adminNote?: string;
}

export interface TicketStore {
  create(ticket: ContactTicketRecord): Promise<void>;
  get(referenceId: string): Promise<ContactTicketRecord | null>;
  /** Every stored ticket, newest first by `createdAt`. */
  list(): Promise<ContactTicketRecord[]>;
  update(referenceId: string, patch: TicketPatch): Promise<ContactTicketRecord | null>;
}

/** Collapse whitespace and cap the excerpt kept for server-side context. */
export function summariseTicketMessage(message: string): string {
  const singleLine = message.replace(/\s+/g, " ").trim();
  if (singleLine.length <= TICKET_SUMMARY_MAX_LENGTH) return singleLine;
  return `${singleLine.slice(0, TICKET_SUMMARY_MAX_LENGTH - 1).trimEnd()}…`;
}

export function createTicketRecord(input: NewTicketInput): ContactTicketRecord {
  const now = input.now ?? Date.now();
  return {
    referenceId: input.referenceId,
    status: "Received",
    createdAt: now,
    updatedAt: now,
    topic: input.topic,
    topicLabel: input.topicLabel,
    summary: summariseTicketMessage(input.message),
    adminNote: "",
    email: normaliseTicketEmail(input.email),
  };
}

/** Validate a Firestore document before trusting it. */
export function parseTicketRecord(value: unknown): ContactTicketRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;

  const referenceId = normaliseTicketReference(data.referenceId);
  if (!referenceId || !isTicketStatus(data.status)) return null;
  if (typeof data.createdAt !== "number" || !Number.isFinite(data.createdAt)) return null;
  if (typeof data.updatedAt !== "number" || !Number.isFinite(data.updatedAt)) return null;

  return {
    referenceId,
    status: data.status,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    topic: typeof data.topic === "string" ? data.topic : "",
    topicLabel: typeof data.topicLabel === "string" ? data.topicLabel : "",
    summary: typeof data.summary === "string" ? data.summary : "",
    adminNote: typeof data.adminNote === "string" ? data.adminNote : "",
    email: normaliseTicketEmail(data.email),
  };
}

/**
 * Strip everything except what the public tracker is allowed to show. The
 * sender email is deliberately not part of the public view.
 */
export function toPublicTicket(record: ContactTicketRecord): PublicTicket {
  const ticket: PublicTicket = {
    referenceId: record.referenceId,
    status: record.status,
    createdAt: new Date(record.createdAt).toISOString(),
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
  if (record.adminNote) ticket.adminNote = record.adminNote;
  return ticket;
}

export function createFirestoreTicketStore(
  db: Firestore,
  now: () => number = Date.now
): TicketStore {
  const tickets = db.collection(CONTACT_TICKETS_COLLECTION);

  return {
    async create(ticket) {
      await tickets.doc(ticket.referenceId).set({
        referenceId: ticket.referenceId,
        status: ticket.status,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
        topic: ticket.topic,
        topicLabel: ticket.topicLabel,
        summary: ticket.summary,
        adminNote: ticket.adminNote,
        email: ticket.email,
      });
    },

    async get(referenceId) {
      const snapshot = await tickets.doc(referenceId).get();
      if (!snapshot.exists) return null;
      return parseTicketRecord(snapshot.data());
    },

    async list() {
      // Tickets are low-volume, so one collection read plus an in-memory sort
      // is simpler than maintaining composite indexes. Malformed documents
      // are skipped rather than breaking the whole admin list.
      const snapshot = await tickets.get();
      return snapshot.docs
        .map((doc) => parseTicketRecord(doc.data()))
        .filter((record): record is ContactTicketRecord => record !== null)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    async update(referenceId, patch) {
      const doc = tickets.doc(referenceId);
      const snapshot = await doc.get();
      if (!snapshot.exists) return null;
      const existing = parseTicketRecord(snapshot.data());
      if (!existing) return null;

      const updatedAt = now();
      const adminNote =
        patch.adminNote === undefined ? existing.adminNote : patch.adminNote;
      await doc.update({ status: patch.status, updatedAt, adminNote });
      return { ...existing, status: patch.status, updatedAt, adminNote };
    },
  };
}

/** Firestore-backed ticket store, or null when Firebase Admin isn't configured. */
export async function getTicketStore(): Promise<TicketStore | null> {
  const db = await getAdminDb();
  return db ? createFirestoreTicketStore(db) : null;
}
