"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Inbox,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/admin-shell";
import { buildPlanHandoffHref } from "@/lib/admin/handoff";
import {
  ADMIN_NOTE_MAX_LENGTH,
  TICKET_STATUSES,
  parseAdminTicket,
  type AdminTicket,
  type TicketStatus,
} from "@/lib/contact/ticket-shared";

/**
 * Admin ticket dashboard.
 *
 * Every request is authorised by the HttpOnly admin session cookie minted
 * when the operator unlocks the panel with `ADMIN_API_KEY`. No key is kept in
 * browser storage; a 401 response locks the panel again.
 */

const SAVED_CONFIRMATION_MS = 3_000;
const DEFAULT_LIST_ERROR =
  "Couldn't load tickets right now. Please try again in a moment.";
const UNAUTHORIZED_LIST_MESSAGE =
  "Your admin session is no longer authorized. Unlock again to continue.";
const UNAUTHORIZED_SAVE_MESSAGE =
  "Your admin session is no longer authorized. Unlock again to continue.";

const STATUS_BADGE: Record<TicketStatus, string> = {
  Received: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  "In Progress": "border-sky-400/25 bg-sky-400/10 text-sky-200",
  Replied: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
};

const STATUS_ICON: Record<TicketStatus, typeof Inbox> = {
  Received: Inbox,
  "In Progress": Clock,
  Replied: MessageCircle,
};

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  timeStyle: "medium",
});

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : timestampFormatter.format(date);
}

function formatClock(ms: number): string {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "" : timeFormatter.format(date);
}

type TicketsResult =
  | { ok: true; tickets: AdminTicket[] }
  | {
      ok: false;
      kind: "unauthorized" | "error";
      message: string;
    };

async function fetchTickets(): Promise<TicketsResult> {
  try {
    const response = await fetch("/api/contact/track?all=true", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => ({}))) as {
      tickets?: unknown;
      error?: unknown;
    };

    if (response.ok) {
      const raw = Array.isArray(payload.tickets) ? payload.tickets : [];
      const tickets = raw
        .map(parseAdminTicket)
        .filter((ticket): ticket is AdminTicket => ticket !== null)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      return { ok: true, tickets };
    }

    if (response.status === 401) {
      return { ok: false, kind: "unauthorized", message: UNAUTHORIZED_LIST_MESSAGE };
    }

    const message =
      typeof payload.error === "string" && payload.error
        ? payload.error
        : DEFAULT_LIST_ERROR;
    return { ok: false, kind: "error", message };
  } catch {
    return {
      ok: false,
      kind: "error",
      message:
        "Couldn't reach the ticket service. Check your connection and try again.",
    };
  }
}

type SaveResult =
  | { ok: true; ticket: AdminTicket }
  | { ok: false; unauthorized?: boolean; message: string };

async function updateTicket(
  referenceId: string,
  patch: { status: TicketStatus; note: string }
): Promise<SaveResult> {
  try {
    const response = await fetch(
      `/api/contact/track?ref=${encodeURIComponent(referenceId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(patch),
        cache: "no-store",
      }
    );
    const payload: unknown = await response.json().catch(() => ({}));

    if (response.ok) {
      // PATCH returns the public ticket shape; the row keeps the email it was
      // listed with (the admin list is the only source of that field).
      const ticket = parseAdminTicket(payload);
      if (ticket) return { ok: true, ticket };
      return { ok: false, message: "The server returned an unexpected response." };
    }

    if (response.status === 401) {
      return { ok: false, unauthorized: true, message: UNAUTHORIZED_SAVE_MESSAGE };
    }

    const error =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: unknown }).error
        : undefined;
    return {
      ok: false,
      message:
        typeof error === "string" && error
          ? error
          : "Couldn't update this ticket. Please try again.",
    };
  } catch {
    return {
      ok: false,
      message: "Couldn't reach the ticket service. Check your connection and try again.",
    };
  }
}

interface TicketRowProps {
  ticket: AdminTicket;
  onSaved: (ticket: AdminTicket) => void;
  onUnauthorized: (message: string) => void;
}

function TicketRow({ ticket, onSaved, onUnauthorized }: TicketRowProps) {
  // Keep an editable draft per row. When the server snapshot changes (after a
  // save or a refresh), sync the draft during render, the React-recommended
  // alternative to a state-setting effect.
  const [syncedFrom, setSyncedFrom] = useState(ticket);
  const [status, setStatus] = useState<TicketStatus>(ticket.status);
  const [note, setNote] = useState(ticket.adminNote ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const mounted = useRef(true);
  const savedTimer = useRef<number | null>(null);

  if (syncedFrom !== ticket) {
    setSyncedFrom(ticket);
    setStatus(ticket.status);
    setNote(ticket.adminNote ?? "");
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    };
  }, []);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError("");

    const result = await updateTicket(ticket.referenceId, {
      status,
      note: note.trim(),
    });
    if (!mounted.current) return;

    setSaving(false);
    if (!result.ok) {
      if (result.unauthorized) {
        onUnauthorized(result.message);
        return;
      }
      setError(result.message);
      return;
    }

    setSaved(true);
    // PATCH only echoes the public ticket fields, so carry the listed email
    // forward for the plan handoff link.
    onSaved({ ...result.ticket, email: result.ticket.email || ticket.email });
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => {
      if (mounted.current) setSaved(false);
    }, SAVED_CONFIRMATION_MS);
  }

  const StatusIcon = STATUS_ICON[ticket.status];
  const statusFieldId = `ticket-status-${ticket.referenceId}`;
  const noteFieldId = `ticket-note-${ticket.referenceId}`;
  const noteNearLimit = note.length > ADMIN_NOTE_MAX_LENGTH - 30;

  return (
    <li className="ux-enter rounded-2xl border border-white/10 bg-zinc-900/70 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/track?ref=${ticket.referenceId}`}
              target="_blank"
              rel="noreferrer"
              title="Open the public tracker in a new tab"
              className="rounded font-mono text-sm font-semibold text-white underline decoration-white/20 underline-offset-4 transition-colors hover:text-amber-200 hover:decoration-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
            >
              {ticket.referenceId}
            </Link>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[ticket.status]}`}
            >
              <StatusIcon size={12} aria-hidden="true" />
              {ticket.status}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Created {formatTimestamp(ticket.createdAt)}
            <span className="mx-1.5 text-slate-700">·</span>
            Updated {formatTimestamp(ticket.updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ticket.email && (
            <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-slate-300">
              <Mail size={11} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{ticket.email}</span>
            </span>
          )}
          <Link
            href={buildPlanHandoffHref({
              email: ticket.email,
              ticketRef: ticket.referenceId,
            })}
            title="Open /admin/plans with this ticket's sender and reference prefilled"
            className="ux-press inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-400/15 hover:text-amber-100"
          >
            <CreditCard size={12} aria-hidden="true" />
            Activate plan
          </Link>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label
            htmlFor={statusFieldId}
            className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500"
          >
            Status
          </label>
          <div className="relative mt-1.5">
            <select
              id={statusFieldId}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as TicketStatus);
                setSaved(false);
                setError("");
              }}
              className="w-full appearance-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 pr-8 text-sm text-white outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            >
              {TICKET_STATUSES.map((option) => (
                <option key={option} value={option} className="bg-[#0d1117] text-white">
                  {option}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500"
            />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={noteFieldId}
              className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500"
            >
              Public note{" "}
              <span className="normal-case tracking-normal text-slate-600">
                (optional)
              </span>
            </label>
            <span
              className={`text-[10px] tabular-nums ${
                noteNearLimit ? "text-amber-400/80" : "text-slate-600"
              }`}
            >
              {note.length}/{ADMIN_NOTE_MAX_LENGTH}
            </span>
          </div>
          <input
            id={noteFieldId}
            type="text"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setSaved(false);
              setError("");
            }}
            placeholder="We have replied to your email."
            maxLength={ADMIN_NOTE_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="ux-press inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Save size={14} aria-hidden="true" />
          )}
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      <div className="mt-2.5 min-h-[1.25rem]" aria-live="polite">
        {saved && !error && (
          <p className="ux-pop inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 size={13} aria-hidden="true" />
            Saved — the public tracker is updated.
          </p>
        )}
        {error && (
          <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-300">
            <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

function TicketsDashboard() {
  const { lock } = useAdminSession();
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState("");

  const requestSeq = useRef(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await fetchTickets();
      if (!active) return;

      if (!result.ok && result.kind === "unauthorized") {
        lock(result.message);
        return;
      }

      setLoading(false);
      setRefreshing(false);
      if (result.ok) {
        setTickets(result.tickets);
        setRefreshedAt(Date.now());
        setListError("");
      } else {
        setListError(result.message);
      }
    })();

    return () => {
      active = false;
    };
  }, [lock]);

  async function handleRefresh() {
    const seq = ++requestSeq.current;
    setRefreshing(true);
    setListError("");

    const result = await fetchTickets();
    if (seq !== requestSeq.current) return;

    setRefreshing(false);
    setLoading(false);
    if (result.ok) {
      setTickets(result.tickets);
      setRefreshedAt(Date.now());
      return;
    }
    if (result.kind === "unauthorized") {
      lock(result.message);
      return;
    }
    setListError(result.message);
  }

  function handleSaved(updated: AdminTicket) {
    setTickets((previous) =>
      previous
        .map((ticket) =>
          ticket.referenceId === updated.referenceId ? updated : ticket
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
            <Ticket size={13} aria-hidden="true" />
            Contact tickets
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Ticket dashboard
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400">
            Move a ticket through Received, In Progress and Replied, and
            leave an optional public note. Changes appear on the public
            tracker immediately. <strong className="font-medium text-slate-300">Activate plan</strong>{" "}
            opens the plan form with the sender&apos;s email and ticket
            reference prefilled.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading || refreshing}
          className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw
            size={14}
            className={loading || refreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          {loading || refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {TICKET_STATUSES.map((status) => {
          const Icon = STATUS_ICON[status];
          const count = tickets.filter((ticket) => ticket.status === status).length;
          return (
            <div
              key={status}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">
                  {status}
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums text-white">
                  {count}
                </p>
              </div>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${STATUS_BADGE[status]}`}
              >
                <Icon size={16} aria-hidden="true" />
              </span>
            </div>
          );
        })}
      </div>

      {listError && (
        <div
          role="alert"
          className="mt-5 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200"
        >
          <span className="flex items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            {listError}
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="rounded-md border border-rose-400/25 px-2.5 py-1 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-400/10 disabled:opacity-60"
          >
            Try again
          </button>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            All tickets
            <span className="ml-2 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs font-medium tabular-nums text-slate-300">
              {tickets.length}
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Newest first
            {refreshedAt !== null && (
              <>
                <span className="mx-1.5 text-slate-700">·</span>
                Refreshed {formatClock(refreshedAt)}
              </>
            )}
          </p>
        </div>
      </div>

      {loading ? (
        <div
          role="status"
          className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-black/20 px-4 py-12 text-sm text-slate-400"
        >
          <Loader2 size={15} className="animate-spin text-amber-400" aria-hidden="true" />
          Loading tickets…
        </div>
      ) : tickets.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
          <Inbox size={24} className="mx-auto text-slate-500" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-200">No tickets yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
            Delivered messages from the contact form will show up here
            automatically.
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-4">
          {tickets.map((ticket) => (
            <TicketRow
              key={ticket.referenceId}
              ticket={ticket}
              onSaved={handleSaved}
              onUnauthorized={(message) => lock(message)}
            />
          ))}
        </ul>
      )}

      <p className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
        <ShieldCheck size={12} aria-hidden="true" />
        Admin only · ticket details stay server-side · session cookie is HttpOnly
      </p>
    </>
  );
}

export function AdminTickets() {
  return (
    <AdminShell active="tickets">
      <TicketsDashboard />
    </AdminShell>
  );
}
