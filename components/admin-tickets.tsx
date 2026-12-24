"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Inbox,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { Logo } from "@/components/logo";
import {
  ADMIN_NOTE_MAX_LENGTH,
  TICKET_STATUSES,
  parsePublicTicket,
  type PublicTicket,
  type TicketStatus,
} from "@/lib/contact/ticket-shared";

/**
 * Admin ticket dashboard.
 *
 * The admin key is entered by the operator at runtime, kept only in React
 * state and sessionStorage for this tab, and never shipped in the bundle.
 * Every read and write is authorised by the server through
 * `Authorization: Bearer <key>`; no ticket data is shown until the key has
 * been accepted.
 */

const SESSION_KEY = "vexora:admin-tickets:key";
const SAVED_CONFIRMATION_MS = 3_000;
const DEFAULT_LIST_ERROR =
  "Couldn't load tickets right now. Please try again in a moment.";
const UNAUTHORIZED_LIST_MESSAGE =
  "That admin key wasn't accepted. Check ADMIN_API_KEY and try again.";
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

function readSessionKey(): string {
  try {
    return window.sessionStorage.getItem(SESSION_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

function writeSessionKey(key: string): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, key);
  } catch {
    // Storage can be blocked (private mode / hardened browser); the key still
    // works in memory for this page view.
  }
}

function clearSessionKey(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

type TicketsResult =
  | { ok: true; tickets: PublicTicket[] }
  | {
      ok: false;
      kind: "unauthorized" | "error";
      message: string;
    };

async function fetchTickets(adminKey: string): Promise<TicketsResult> {
  try {
    const response = await fetch("/api/contact/track?all=true", {
      headers: { Authorization: `Bearer ${adminKey}` },
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => ({}))) as {
      tickets?: unknown;
      error?: unknown;
    };

    if (response.ok) {
      const raw = Array.isArray(payload.tickets) ? payload.tickets : [];
      const tickets = raw
        .map(parsePublicTicket)
        .filter((ticket): ticket is PublicTicket => ticket !== null)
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
  | { ok: true; ticket: PublicTicket }
  | { ok: false; unauthorized?: boolean; message: string };

async function updateTicket(
  adminKey: string,
  referenceId: string,
  patch: { status: TicketStatus; note: string }
): Promise<SaveResult> {
  try {
    const response = await fetch(
      `/api/contact/track?ref=${encodeURIComponent(referenceId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
        cache: "no-store",
      }
    );
    const payload: unknown = await response.json().catch(() => ({}));

    if (response.ok) {
      const ticket = parsePublicTicket(payload);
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
  ticket: PublicTicket;
  adminKey: string;
  onSaved: (ticket: PublicTicket) => void;
  onUnauthorized: (message: string) => void;
}

function TicketRow({ ticket, adminKey, onSaved, onUnauthorized }: TicketRowProps) {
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

    const result = await updateTicket(adminKey, ticket.referenceId, {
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
    onSaved(result.ticket);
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

type AuthState =
  | { phase: "checking" }
  | { phase: "locked"; message?: string }
  | { phase: "unlocked"; key: string };

export function AdminTickets() {
  const [auth, setAuth] = useState<AuthState>({ phase: "checking" });
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState("");

  const [tickets, setTickets] = useState<PublicTicket[]>([]);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState("");

  const requestSeq = useRef(0);

  // Validate any saved tab key with the server before trusting it. State is
  // only updated after the promise settles, never synchronously in the effect.
  useEffect(() => {
    let active = true;
    void (async () => {
      const stored = readSessionKey();
      if (!stored) {
        await Promise.resolve();
        if (active) setAuth({ phase: "locked" });
        return;
      }

      const result = await fetchTickets(stored);
      if (!active) return;

      if (result.ok) {
        setTickets(result.tickets);
        setRefreshedAt(Date.now());
        setListError("");
        setAuth({ phase: "unlocked", key: stored });
        return;
      }

      if (result.kind === "unauthorized") {
        clearSessionKey();
        setAuth({
          phase: "locked",
          message: "Your saved admin key was rejected. Enter it again to continue.",
        });
        return;
      }

      // Couldn't verify the key (service down / misconfigured): do not unlock.
      setAuth({ phase: "locked", message: result.message });
    })();

    return () => {
      active = false;
    };
  }, []);

  function lock(message?: string) {
    requestSeq.current += 1;
    clearSessionKey();
    setAuth({ phase: "locked", message });
    setTickets([]);
    setRefreshedAt(null);
    setListError("");
    setRefreshing(false);
    setKeyInput("");
    setShowKey(false);
    setAuthError("");
  }

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = keyInput.trim();
    if (!key) {
      setAuthError("Enter your ADMIN_API_KEY to continue.");
      return;
    }

    setUnlocking(true);
    setAuthError("");
    const result = await fetchTickets(key);
    setUnlocking(false);

    if (!result.ok) {
      setAuthError(result.message);
      return;
    }

    writeSessionKey(key);
    setKeyInput("");
    setShowKey(false);
    setTickets(result.tickets);
    setRefreshedAt(Date.now());
    setListError("");
    setAuth({ phase: "unlocked", key });
  }

  async function handleRefresh() {
    if (auth.phase !== "unlocked") return;
    const key = auth.key;
    const seq = ++requestSeq.current;
    setRefreshing(true);
    setListError("");

    const result = await fetchTickets(key);
    if (seq !== requestSeq.current) return;

    setRefreshing(false);
    if (result.ok) {
      setTickets(result.tickets);
      setRefreshedAt(Date.now());
      return;
    }
    if (result.kind === "unauthorized") {
      lock(UNAUTHORIZED_SAVE_MESSAGE);
      return;
    }
    setListError(result.message);
  }

  function handleSaved(updated: PublicTicket) {
    setTickets((previous) =>
      previous
        .map((ticket) =>
          ticket.referenceId === updated.referenceId ? updated : ticket
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    );
  }

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07090e]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300">
              Admin
            </span>
          </div>

          {auth.phase === "unlocked" ? (
            <div className="flex items-center gap-2">
              <Link
                href="/track"
                className="hidden rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white sm:inline-flex"
              >
                Public tracker
              </Link>
              <button
                type="button"
                onClick={() => lock()}
                className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <Lock size={14} aria-hidden="true" />
                Lock
              </button>
            </div>
          ) : (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Back to site
            </Link>
          )}
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8"
      >
        {auth.phase === "checking" && (
          <div
            role="status"
            className="mx-auto mt-16 flex max-w-md items-center justify-center gap-2.5 rounded-2xl border border-white/10 bg-zinc-900/70 px-5 py-4 text-sm text-slate-300 backdrop-blur-xl"
          >
            <Loader2 size={16} className="animate-spin text-amber-400" aria-hidden="true" />
            Checking saved session…
          </div>
        )}

        {auth.phase === "locked" && (
          <div className="mx-auto max-w-md">
            <div className="ux-enter rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/25 bg-amber-400/10">
                <KeyRound size={20} className="text-amber-400" aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
                Admin ticket access
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Enter the <code className="font-mono text-xs text-slate-300">ADMIN_API_KEY</code>{" "}
                configured for this deployment to view and update contact
                tickets. The key is checked by the server before anything is
                shown.
              </p>

              {auth.message && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-amber-200"
                >
                  <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {auth.message}
                </div>
              )}

              <form onSubmit={handleUnlock} noValidate className="mt-5 space-y-3">
                <label
                  htmlFor="admin-api-key"
                  className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
                >
                  Admin API key
                </label>
                <div className="relative">
                  <KeyRound
                    size={15}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    id="admin-api-key"
                    name="admin-api-key"
                    type={showKey ? "text" : "password"}
                    value={keyInput}
                    onChange={(event) => {
                      setKeyInput(event.target.value);
                      setAuthError("");
                    }}
                    placeholder="Paste ADMIN_API_KEY"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full rounded-lg border border-white/10 bg-black/30 py-2.5 pl-9 pr-11 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? "Hide admin key" : "Show admin key"}
                    aria-pressed={showKey}
                    className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center justify-center rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                  >
                    {showKey ? (
                      <EyeOff size={15} aria-hidden="true" />
                    ) : (
                      <Eye size={15} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {authError && (
                  <p
                    role="alert"
                    className="flex items-start gap-1.5 text-xs leading-relaxed text-rose-300"
                  >
                    <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={unlocking}
                  className="ux-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {unlocking ? (
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck size={15} aria-hidden="true" />
                  )}
                  {unlocking ? "Checking key…" : "Unlock dashboard"}
                </button>
              </form>

              <p className="mt-5 flex items-start gap-2 border-t border-white/[0.06] pt-4 text-[11px] leading-relaxed text-slate-500">
                <Lock size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                The key is kept only in this browser tab (sessionStorage) for
                the current session. Closing the tab or choosing Lock clears it.
              </p>
            </div>
          </div>
        )}

        {auth.phase === "unlocked" && (
          <div className="ux-enter">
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
                  tracker immediately.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="ux-press inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                {refreshing ? "Refreshing…" : "Refresh"}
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

            {tickets.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
                <Inbox
                  size={24}
                  className="mx-auto text-slate-500"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  No tickets yet
                </p>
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
                    adminKey={auth.key}
                    onSaved={handleSaved}
                    onUnauthorized={(message) => lock(message)}
                  />
                ))}
              </ul>
            )}

            <p className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
              <ShieldCheck size={12} aria-hidden="true" />
              Admin only · ticket details stay server-side · key never leaves this tab
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
