"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Mail,
  MessageCircle,
  RotateCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { isTurnstileEnabled } from "@/lib/bot/turnstile-client";
import {
  CONTACT_TOPICS,
  DEFAULT_CONTACT_TOPIC,
  validateContactInput,
  type ContactTopicId,
} from "@/lib/contact/message";

interface UpgradeContextProp {
  plan: "growth" | "pro";
  planName: string;
  priceLabel: string;
  methodLabel: string;
  defaultMessage: string;
}

interface ContactFormProps {
  /** Monitored inbox shown in the copyable badge, when configured. */
  supportEmail: string;
  initialTopic?: ContactTopicId;
  upgrade?: UpgradeContextProp | null;
}

type DeliveryState =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "delivered"; reference: string }
  | { status: "error"; message: string };

const TOPIC_ICONS: Record<ContactTopicId, typeof Bug> = {
  bug: Bug,
  security: ShieldAlert,
  upgrade: CreditCard,
  pro: Sparkles,
  general: MessageCircle,
};

const FIELD_CLASS =
  "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20";

export function ContactForm({
  supportEmail,
  initialTopic,
  upgrade,
}: ContactFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<ContactTopicId>(initialTopic ?? DEFAULT_CONTACT_TOPIC);
  const [message, setMessage] = useState(upgrade?.defaultMessage ?? "");
  const [auditUrl, setAuditUrl] = useState("");
  // Honeypot: hidden from humans and assistive tech; bots that fill it get a
  // harmless success and no email is sent.
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<DeliveryState>({ status: "idle" });
  const [copied, setCopied] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const captchaEnabled = isTurnstileEnabled();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaError, setCaptchaError] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  const sendingRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);
  const refCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (refCopyTimerRef.current !== null) window.clearTimeout(refCopyTimerRef.current);
    };
  }, []);

  async function copyInbox() {
    if (!supportEmail) return;
    try {
      await navigator.clipboard.writeText(supportEmail);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopied(false);
    }
  }

  async function copyReference(reference: string) {
    try {
      await navigator.clipboard.writeText(reference);
      setCopiedRef(true);
      if (refCopyTimerRef.current !== null) window.clearTimeout(refCopyTimerRef.current);
      refCopyTimerRef.current = window.setTimeout(() => setCopiedRef(false), 1_800);
    } catch {
      setCopiedRef(false);
    }
  }

  function resetCaptcha() {
    setCaptchaToken(null);
    setCaptchaError("");
    setCaptchaResetKey((key) => key + 1);
  }

  async function submitMessage() {
    if (sendingRef.current) return;

    const validation = validateContactInput({ name, email, topic, message, auditUrl });
    if (!validation.ok) {
      setState({ status: "error", message: validation.error });
      return;
    }
    if (captchaEnabled && !captchaToken) {
      setState({
        status: "error",
        message: "Complete the security check before sending your message.",
      });
      return;
    }

    sendingRef.current = true;
    setState({ status: "sending" });

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: validation.value.name,
          email: validation.value.email,
          topic: validation.value.topic,
          message: validation.value.message,
          auditUrl: validation.value.auditUrl,
          website,
          captchaToken: captchaToken ?? undefined,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        reference?: string;
        error?: string;
        code?: string;
      };

      if (!response.ok || !data.ok || !data.reference) {
        const messageText =
          data.error || "Couldn't deliver your message right now. Please retry.";
        const captchaCode =
          data.code === "captcha_required" ||
          data.code === "captcha_failed" ||
          data.code === "captcha_unavailable";

        if (captchaEnabled) {
          // Turnstile tokens are single-use, so a failed attempt needs a fresh
          // check before the retry can pass verification.
          setCaptchaToken(null);
          setCaptchaResetKey((key) => key + 1);
          setCaptchaError(captchaCode ? messageText : "");
        }
        setState({ status: "error", message: messageText });
        return;
      }

      setState({ status: "delivered", reference: data.reference });
    } catch {
      if (captchaEnabled) {
        setCaptchaToken(null);
        setCaptchaResetKey((key) => key + 1);
        setCaptchaError("");
      }
      setState({
        status: "error",
        message: "Couldn't reach the contact service. Check your connection and retry.",
      });
    } finally {
      sendingRef.current = false;
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage();
  }

  function sendAnother() {
    setName("");
    setEmail("");
    setTopic(initialTopic ?? DEFAULT_CONTACT_TOPIC);
    setMessage(upgrade?.defaultMessage ?? "");
    setAuditUrl("");
    setCopiedRef(false);
    setState({ status: "idle" });
    resetCaptcha();
  }

  return (
    <div className="ux-enter mt-8">
      {upgrade && (
        <div className="mb-5 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
            Upgrade request · {upgrade.planName} · {upgrade.priceLabel}/mo
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-100/75">
            {upgrade.methodLabel}. Send this message and we&apos;ll reply with payment
            instructions and attach the plan to your account. Global checkout is also
            available on the pricing page.
          </p>
        </div>
      )}
      {supportEmail && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/70 px-4 py-3 shadow-xl shadow-black/20 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-amber-400">
              <Mail size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
                Inbox
              </p>
              <p className="truncate font-mono text-sm text-slate-200">{supportEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyInbox()}
            aria-label={copied ? "Inbox address copied" : `Copy ${supportEmail}`}
            className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
        {state.status === "delivered" ? (
          <div role="status" className="ux-pop flex flex-col items-center py-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-400/25 bg-emerald-400/10">
              <CheckCircle2 size={20} className="text-emerald-400" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-white">Message delivered</h2>
            <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-400">
              It landed in our inbox. We&apos;ll reply by email.
            </p>
            <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
              Reference
            </p>
            <div className="mt-1.5 flex items-stretch overflow-hidden rounded-lg border border-white/10 bg-black/30">
              <Link
                href={`/track?ref=${state.reference}`}
                aria-label={`Track ticket ${state.reference}`}
                className="inline-flex items-center px-3 py-2 font-mono text-xs text-slate-300 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/50"
              >
                <span className="font-semibold text-white underline decoration-white/25 underline-offset-4">
                  {state.reference}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => void copyReference(state.reference)}
                aria-label={copiedRef ? "Reference copied" : `Copy reference ${state.reference}`}
                className="ux-press inline-flex items-center gap-1 border-l border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white"
              >
                {copiedRef ? (
                  <Check size={12} className="text-emerald-400" />
                ) : (
                  <Copy size={12} />
                )}
                {copiedRef ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-500">
              Save this reference to follow your ticket status any time.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Link
                href={`/track?ref=${state.reference}`}
                className="ux-press inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
              >
                <Activity size={15} />
                Track status
              </Link>
              <button
                type="button"
                onClick={sendAnother}
                className="ux-press inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/[0.08]"
              >
                <RotateCw size={14} />
                Send another
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="relative space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                  Name
                </span>
                <input
                  type="text"
                  name="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  maxLength={80}
                  required
                  className={FIELD_CLASS}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                  Email
                </span>
                <input
                  type="email"
                  name="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  maxLength={254}
                  required
                  className={FIELD_CLASS}
                />
              </label>
            </div>

            <fieldset>
              <legend className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-400">
                Topic
              </legend>
              <div className="flex flex-wrap gap-2">
                {CONTACT_TOPICS.map((item) => {
                  const Icon = TOPIC_ICONS[item.id];
                  const active = topic === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTopic(item.id)}
                      className={`ux-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-amber-400/40 bg-amber-400/10 text-amber-200"
                          : "border-white/10 bg-white/[0.02] text-slate-300 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <Icon size={13} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                Message
              </span>
              <textarea
                name="message"
                rows={6}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Tell us what happened, what you expected, or what you need."
                maxLength={5000}
                required
                className={`${FIELD_CLASS} resize-y leading-relaxed`}
              />
              <span className="mt-1.5 block text-right font-mono text-[11px] tabular-nums text-slate-600">
                {message.length}/5000
              </span>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-slate-400">
                Audit or report URL{" "}
                <span className="normal-case tracking-normal text-slate-600">(optional)</span>
              </span>
              <input
                type="url"
                name="auditUrl"
                value={auditUrl}
                onChange={(event) => setAuditUrl(event.target.value)}
                placeholder="https://example.com or a saved report link"
                inputMode="url"
                maxLength={2048}
                className={FIELD_CLASS}
              />
            </label>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-[9999px] top-auto h-px w-px overflow-hidden"
            >
              <label>
                Website
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </label>
            </div>

            {captchaEnabled && (
              <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-4">
                {captchaToken ? (
                  <div role="status" className="flex items-center justify-between gap-3">
                    <div>
                      <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                        <ShieldCheck size={15} className="text-amber-400" />
                        Security check
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Verified — you&apos;re ready to send.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 size={14} />
                      Verified
                    </span>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                        <ShieldCheck size={15} className="text-amber-400" />
                        Security check
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        Complete the quick check below to send your message.
                      </p>
                    </div>
                    <div className="mt-4 flex justify-center rounded-lg border border-white/10 bg-black/30 px-3 py-2.5">
                      <TurnstileWidget
                        action="contact"
                        onToken={(token) => {
                          setCaptchaError("");
                          setCaptchaToken(token);
                        }}
                        onError={(messageText) => {
                          setCaptchaToken(null);
                          setCaptchaError(messageText);
                        }}
                        onExpire={() => {
                          setCaptchaToken(null);
                          setCaptchaError(
                            "Security check expired. Complete it again to send your message."
                          );
                          setCaptchaResetKey((key) => key + 1);
                        }}
                        resetKey={captchaResetKey}
                        className="flex min-h-[65px] items-center justify-center"
                      />
                    </div>
                    {captchaError && (
                      <div
                        role="alert"
                        className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2"
                      >
                        <p className="text-xs leading-relaxed text-rose-200">{captchaError}</p>
                        <button
                          type="button"
                          onClick={resetCaptcha}
                          className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                        >
                          <RotateCw size={12} />
                          Retry check
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {state.status === "error" && (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3"
              >
                <p className="flex items-start gap-2 text-sm leading-relaxed text-rose-200">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  {state.message}
                </p>
                <button
                  type="button"
                  onClick={() => void submitMessage()}
                  className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]"
                >
                  <RotateCw size={12} />
                  Retry
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-5">
              <button
                type="submit"
                disabled={state.status === "sending" || (captchaEnabled && !captchaToken)}
                className="ux-press inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {state.status === "sending" ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    Send message
                  </>
                )}
              </button>
              <p className="text-xs leading-relaxed text-slate-500">
                Delivered straight to our inbox.{" "}
                {supportEmail ? "No mail client needed." : "We reply by email."}
              </p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
