"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Inbox,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  isTicketStatus,
  normaliseTicketReference,
  type PublicTicket,
  type TicketStatus,
} from "@/lib/contact/ticket-shared";

const POLL_INTERVAL_MS = 25_000;

const INVALID_REFERENCE_MESSAGE =
  "Enter a valid reference ID in the format VX-XXXXXX, for example VX-370689.";

const NOT_FOUND_MESSAGE = "No ticket found for that reference ID.";
const UNAVAILABLE_MESSAGE =
  "Couldn't load this ticket right now. Please try again in a moment.";

type LookupState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; ticket: PublicTicket }
  | { status: "error"; message: string; notFound?: boolean };

interface TimelineStep {
  status: TicketStatus;
  title: string;
  description: string;
  icon: typeof Inbox;
}

const TIMELINE: TimelineStep[] = [
  {
    status: "Received",
    title: "Received",
    description: "Your message reached the Vexora inbox.",
    icon: Inbox,
  },
  {
    status: "In Progress",
    title: "In Progress",
    description: "We're reviewing it and putting together an answer.",
    icon: Clock,
  },
  {
    status: "Replied",
    title: "Replied",
    description: "We've answered by email. Check the inbox you wrote from.",
    icon: MessageCircle,
  },
];

const STATUS_BADGE: Record<TicketStatus, string> = {
  Received: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  "In Progress": "border-sky-400/25 bg-sky-400/10 text-sky-200",
  Replied: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
};

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : timestampFormatter.format(date);
}

/** Pick only the fields the public API is allowed to return. */
function toPublicTicket(payload: Record<string, unknown>): PublicTicket | null {
  const { referenceId, status, createdAt, updatedAt, adminNote } = payload;
  if (
    typeof referenceId !== "string" ||
    !normaliseTicketReference(referenceId) ||
    !isTicketStatus(status) ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  ) {
    return null;
  }

  const ticket: PublicTicket = {
    referenceId,
    status,
    createdAt,
    updatedAt,
  };
  if (typeof adminNote === "string" && adminNote) ticket.adminNote = adminNote;
  return ticket;
}

type TicketOutcome =
  | { kind: "found"; ticket: PublicTicket }
  | { kind: "error"; message: string; notFound?: boolean };

/** Network-only lookup: never touches React state, so effects can call it. */
async function requestTicket(reference: string): Promise<TicketOutcome> {
  try {
    const response = await fetch(
      `/api/contact/track?ref=${encodeURIComponent(reference)}`,
      { cache: "no-store" }
    );
    const payload = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    const ticket = toPublicTicket(payload);
    if (response.ok && ticket) return { kind: "found", ticket };

    const message =
      typeof payload.error === "string" && payload.error
        ? payload.error
        : response.status === 404
          ? NOT_FOUND_MESSAGE
          : UNAVAILABLE_MESSAGE;
    return {
      kind: "error",
      message,
      notFound: response.status === 404,
    };
  } catch {
    return {
      kind: "error",
      message:
        "Couldn't reach the tracking service. Check your connection and retry.",
    };
  }
}

export function TrackLookup() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const refParam = searchParams.get("ref") ?? "";
  const initialReference = normaliseTicketReference(refParam);

  const [input, setInput] = useState(initialReference ?? refParam);
  const [state, setState] = useState<LookupState>(() => {
    if (initialReference) return { status: "loading" };
    if (refParam) {
      return { status: "error", message: INVALID_REFERENCE_MESSAGE, notFound: true };
    }
    return { status: "idle" };
  });
  const [lastRefParam, setLastRefParam] = useState(refParam);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  const requestSeq = useRef(0);
  const copyTimer = useRef<number | null>(null);

  // Keep the form and loading/error states in sync when the ?ref= parameter
  // changes (address-bar navigation, back/forward). Adjusting during render is
  // the React-recommended alternative to a state-setting effect.
  if (lastRefParam !== refParam) {
    setLastRefParam(refParam);
    const parsed = normaliseTicketReference(refParam);
    setRefreshing(false);
    if (parsed) {
      setInput(parsed);
      setState({ status: "loading" });
    } else if (refParam) {
      setInput(refParam);
      setState({ status: "error", message: INVALID_REFERENCE_MESSAGE, notFound: true });
    } else {
      setState({ status: "idle" });
    }
  }

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const loadTicket = useCallback(
    async (reference: string, options: { silent?: boolean } = {}) => {
      const seq = ++requestSeq.current;
      const outcome = await requestTicket(reference);
      if (seq !== requestSeq.current) return;

      if (outcome.kind === "found") {
        setState({ status: "found", ticket: outcome.ticket });
        setRefreshing(false);
        return;
      }

      setRefreshing(false);
      // A background poll must never replace a visible ticket with an error.
      if (options.silent) return;
      setState({
        status: "error",
        message: outcome.message,
        notFound: outcome.notFound,
      });
    },
    []
  );

  // Auto-load whenever the query parameter changes, including ?ref= links.
  // State is only touched in the promise callback once the request settles.
  useEffect(() => {
    const reference = normaliseTicketReference(refParam);
    if (!reference) return;

    const seq = ++requestSeq.current;
    let active = true;
    void requestTicket(reference).then((outcome) => {
      if (!active || seq !== requestSeq.current) return;
      if (outcome.kind === "found") {
        setState({ status: "found", ticket: outcome.ticket });
      } else {
        setState({
          status: "error",
          message: outcome.message,
          notFound: outcome.notFound,
        });
      }
      setRefreshing(false);
    });

    return () => {
      active = false;
    };
  }, [refParam]);

  const activeReference =
    state.status === "found" ? state.ticket.referenceId : "";

  // Poll gently while a ticket is on screen so status changes show up live.
  useEffect(() => {
    if (!activeReference) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadTicket(activeReference, { silent: true });
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activeReference, loadTicket]);

  function lookup(raw: string, updateUrl: boolean) {
    const reference = normaliseTicketReference(raw);
    if (!reference) {
      setState({ status: "error", message: INVALID_REFERENCE_MESSAGE, notFound: true });
      return;
    }

    setInput(reference);
    setRefreshing(false);

    if (updateUrl && reference !== refParam) {
      const params = new URLSearchParams(searchParams.toString());
      params.set("ref", reference);
      setState({ status: "loading" });
      router.replace(`/track?${params.toString()}`, { scroll: false });
      return;
    }

    setState({ status: "loading" });
    void loadTicket(reference);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    lookup(input, true);
  }

  function refresh(reference: string) {
    setRefreshing(true);
    void loadTicket(reference, { silent: true });
  }

  async function copyReference(reference: string) {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="ux-enter mt-8">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-6"
      >
        <label
          htmlFor="ticket-reference"
          className="block text-xs font-medium uppercase tracking-wide text-slate-400"
        >
          Reference ID
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              id="ticket-reference"
              name="reference"
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="VX-370689"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={16}
              className="w-full rounded-lg border border-white/10 bg-black/30 py-2.5 pl-9 pr-3 font-mono text-sm uppercase text-white placeholder:font-sans placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
            />
          </div>
          <button
            type="submit"
            disabled={state.status === "loading"}
            className="ux-press inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {state.status === "loading" ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Search size={15} />
            )}
            Track ticket
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          Use the reference shown when you sent your message. References are
          case-insensitive.
        </p>
      </form>

      <div
        className="mt-4 space-y-4"
        aria-live="polite"
        aria-busy={state.status === "loading"}
      >
        {state.status === "idle" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-slate-500">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-slate-500" />
            This page only shows the ticket status, timestamps and any public
            note. Your name, email and message stay private.
          </div>
        )}

        {state.status === "loading" && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-2xl border border-white/10 bg-zinc-900/50 px-5 py-4 text-sm text-slate-300 backdrop-blur-xl"
          >
            <Loader2 size={16} className="animate-spin text-amber-400" />
            Checking ticket status…
          </div>
        )}

        {state.status === "error" && (
          <div
            role="alert"
            className="rounded-2xl border border-white/10 bg-zinc-900/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl"
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  state.notFound
                    ? "border-white/10 bg-white/[0.04] text-slate-300"
                    : "border-rose-400/20 bg-rose-400/[0.08] text-rose-300"
                }`}
              >
                {state.notFound ? <Search size={15} /> : <AlertCircle size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">
                  {state.notFound ? "Ticket not found" : "Couldn't load ticket"}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  {state.message}
                </p>
                {state.notFound && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    Double-check the reference from your delivered message. It
                    looks like{" "}
                    <span className="font-mono text-slate-400">VX-370689</span>{" "}
                    and is only created once a message has been delivered.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => lookup(input, false)}
                className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
              >
                <RefreshCw size={12} />
                Check again
              </button>
            </div>
          </div>
        )}

        {state.status === "found" && (
          <TicketResult
            ticket={state.ticket}
            refreshing={refreshing}
            copied={copied}
            onRefresh={() => refresh(state.ticket.referenceId)}
            onCopy={() => void copyReference(state.ticket.referenceId)}
          />
        )}
      </div>
    </div>
  );
}

interface TicketResultProps {
  ticket: PublicTicket;
  refreshing: boolean;
  copied: boolean;
  onRefresh: () => void;
  onCopy: () => void;
}

function TicketResult({
  ticket,
  refreshing,
  copied,
  onRefresh,
  onCopy,
}: TicketResultProps) {
  const currentIndex = Math.max(
    0,
    TIMELINE.findIndex((step) => step.status === ticket.status)
  );

  return (
    <section className="ux-pop overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70 shadow-2xl shadow-black/40 backdrop-blur-xl">
      <div className="border-b border-white/[0.06] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
              Ticket
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg font-semibold tracking-tight text-white sm:text-xl">
                {ticket.referenceId}
              </span>
              <button
                type="button"
                onClick={onCopy}
                aria-label={
                  copied
                    ? "Reference copied"
                    : `Copy reference ${ticket.referenceId}`
                }
                className="ux-press inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white"
              >
                {copied ? (
                  <Check size={12} className="text-emerald-400" />
                ) : (
                  <Copy size={12} />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_BADGE[ticket.status]}`}
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-current"
            />
            {ticket.status}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Clock size={12} />
            Opened{" "}
            <time dateTime={ticket.createdAt} className="text-slate-400">
              {formatTimestamp(ticket.createdAt)}
            </time>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw size={12} />
            Updated{" "}
            <time dateTime={ticket.updatedAt} className="text-slate-400">
              {formatTimestamp(ticket.updatedAt)}
            </time>
          </span>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
            Progress
          </h2>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={12}
              className={refreshing ? "animate-spin" : undefined}
            />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        <ol className="mt-5">
          {TIMELINE.map((step, index) => {
            const completed = index < currentIndex;
            const current = index === currentIndex;
            const Icon = step.icon;
            const isReplied = step.status === "Replied";

            const nodeClass = completed
              ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300"
              : current
                ? isReplied
                  ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300 ring-4 ring-emerald-400/10"
                  : "border-amber-400/50 bg-amber-400/10 text-amber-300 ring-4 ring-amber-400/10"
                : "border-white/10 bg-white/[0.02] text-slate-600";

            const titleClass = current
              ? "text-white"
              : completed
                ? "text-slate-200"
                : "text-slate-500";

            // Only the creation time and the latest status change are stored,
            // so the timeline never invents a timestamp it doesn't have.
            const timestamp =
              step.status === "Received"
                ? ticket.createdAt
                : step.status === ticket.status
                  ? ticket.updatedAt
                  : null;

            return (
              <li
                key={step.status}
                className="relative flex gap-3.5 pb-7 last:pb-0"
                aria-current={current ? "step" : undefined}
              >
                {index < TIMELINE.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-4 top-9 h-[calc(100%-2.25rem)] w-px ${
                      index < currentIndex ? "bg-amber-400/40" : "bg-white/10"
                    }`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${nodeClass}`}
                >
                  {completed ? <Check size={15} /> : <Icon size={15} />}
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <p className={`text-sm font-semibold ${titleClass}`}>
                      {step.title}
                    </p>
                    {timestamp ? (
                      <time
                        dateTime={timestamp}
                        className="font-mono text-[11px] text-slate-500"
                      >
                        {formatTimestamp(timestamp)}
                      </time>
                    ) : !current ? (
                      <span className="text-[11px] text-slate-600">
                        {completed ? "Done" : "Pending"}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      completed || current ? "text-slate-400" : "text-slate-600"
                    }`}
                  >
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        {ticket.adminNote ? (
          <div className="mt-6 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-4">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
              <MessageCircle size={13} />
              Note from Vexora
            </p>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">
              {ticket.adminNote}
            </p>
          </div>
        ) : null}

        {ticket.status === "Replied" && !ticket.adminNote ? (
          <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-slate-400">
            <CheckCircle2
              size={14}
              className="mt-0.5 shrink-0 text-emerald-400"
            />
            We&apos;ve replied to your message — check the inbox you wrote
            from.
          </p>
        ) : null}
      </div>
    </section>
  );
}
