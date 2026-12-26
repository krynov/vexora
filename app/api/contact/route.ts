import { NextResponse } from "next/server";
import { clientKeyFromHeaders, rateLimit } from "@/lib/audit/guard";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import {
  captchaErrorStatus,
  getClientIp,
  verifyTurnstileToken,
  type TurnstileFailure,
} from "@/lib/bot/turnstile";
import { readContactConfig } from "@/lib/contact/config";
import { sendContactEmail } from "@/lib/contact/delivery";
import {
  buildContactEmail,
  createContactReference,
  isHoneypotFilled,
  validateContactInput,
} from "@/lib/contact/message";
import { createTicketRecord, getTicketStore } from "@/lib/contact/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_384;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60_000;

function json(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function contactCaptchaError(reason: TurnstileFailure): {
  error: string;
  code: "captcha_required" | "captcha_failed" | "captcha_unavailable";
} {
  switch (reason) {
    case "missing_token":
      return {
        error: "Complete the security check before sending your message.",
        code: "captcha_required",
      };
    case "rejected":
      return {
        error: "Security check expired. Complete it again to send your message.",
        code: "captcha_failed",
      };
    case "unavailable":
      return {
        error: "Security check is temporarily unavailable. Try again in a moment.",
        code: "captcha_unavailable",
      };
  }
}

export async function POST(req: Request) {
  // 1. Parse a bounded JSON payload before doing any network work.
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return json({ error: error.message }, 413);
    if (error instanceof UnsupportedMediaTypeError) return json({ error: error.message }, 415);
    return json({ error: "Invalid request body." }, 400);
  }

  const raw =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

  // 2. Honeypot: hidden fields are invisible to humans. Pretend success so a
  //    bot gets no signal, but never send an email.
  if (isHoneypotFilled(raw)) {
    return json({ ok: true, reference: createContactReference() }, 200);
  }

  // 3. Validate and sanitise every field (lengths, email shape, topic, URL).
  const validation = validateContactInput(raw);
  if (!validation.ok) {
    return json({ error: validation.error, field: validation.field }, 400);
  }

  // 4. Per-IP rate limit, backed by the shared Upstash limiter when configured.
  const ipKey = clientKeyFromHeaders(req.headers);
  const limited = await rateLimit(`contact:${ipKey}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (!limited.allowed) {
    const retryAfter = Math.max(1, limited.retryAfter);
    const minutes = Math.max(1, Math.ceil(retryAfter / 60));
    return json(
      {
        error: `Too many messages from this connection. Try again in ${minutes} minute${
          minutes === 1 ? "" : "s"
        }.`,
      },
      429,
      { "Retry-After": String(retryAfter) }
    );
  }

  // 5. Cloudflare Turnstile, pinned to the contact action. Inert without keys.
  const captcha = await verifyTurnstileToken(
    raw.captchaToken,
    getClientIp(req),
    "contact"
  );
  if (!captcha.ok) {
    return json(contactCaptchaError(captcha.reason), captchaErrorStatus(captcha.reason));
  }

  // 6. Delivery must be configured. Fail clearly instead of pretending it sent.
  const config = readContactConfig();
  if (!config) {
    console.error("[contact] no email delivery configured");
    return json(
      { error: "The contact inbox isn't configured yet. Please try again later." },
      503
    );
  }

  const reference = createContactReference();
  const email = buildContactEmail(validation.value, reference);
  try {
    await sendContactEmail(email, config);
  } catch (error) {
    console.error(
      "[contact] delivery failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't deliver your message right now. Please try again in a moment." },
      502
    );
  }

  // 7. Record a ticket so the sender can follow its status on /track. The
  //    email is already on its way, so a storage hiccup must never turn a
  //    delivered message into an error the sender would retry.
  try {
    const store = await getTicketStore();
    if (!store) {
      console.error("[contact] ticket not saved: Firebase Admin isn't configured");
    } else {
      await store.create(
        createTicketRecord({
          referenceId: reference,
          topic: validation.value.topic,
          topicLabel: validation.value.topicLabel,
          message: validation.value.message,
          email: validation.value.email,
        })
      );
    }
  } catch (error) {
    console.error(
      "[contact] ticket save failed:",
      error instanceof Error ? error.message : "unknown error"
    );
  }

  return json({ ok: true, reference }, 200);
}
