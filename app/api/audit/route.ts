import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { assertPublicHttpUrl, BlockedUrlError, clientKeyFromHeaders, rateLimit } from "@/lib/audit/guard";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";

// DNS + TLS checks need Node's built-in modules — not available on Edge.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_URL_LENGTH = 2048;
const MAX_BODY_BYTES = 4_096;
const MINUTE_LIMIT = 10;
const DAY_LIMIT = 100;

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

function minuteHeaders(remaining: number): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(MINUTE_LIMIT),
    "X-RateLimit-Remaining": String(Math.max(0, remaining)),
  };
}

export async function POST(req: Request) {
  // Access model: the audit endpoint is public and read-only, protected by
  // URL validation (SSRF guard) and request rate limiting. It stores nothing,
  // so there is no tenant data to authorize.
  //
  // Rate limiting runs before the body is read so a bad payload still costs
  // the caller a slot. The key only accepts parsed IPs from platform headers,
  // so rotating a spoofed header cannot buy a fresh bucket.

  const client = clientKeyFromHeaders(req.headers);

  const perMinute = await rateLimit(`audit:minute:${client}`, MINUTE_LIMIT, 60_000);
  if (!perMinute.allowed) {
    return json(
      {
        error: `You're scanning too fast. Try again in ${perMinute.retryAfter}s — the limit is ${MINUTE_LIMIT} audits per minute.`,
      },
      429,
      {
        ...minuteHeaders(0),
        "Retry-After": String(perMinute.retryAfter),
      }
    );
  }

  const perDay = await rateLimit(`audit:day:${client}`, DAY_LIMIT, 86_400_000);
  if (!perDay.allowed) {
    return json(
      {
        error: "You've reached the daily audit limit for this connection. Try again tomorrow.",
      },
      429,
      {
        "Retry-After": String(perDay.retryAfter),
      }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return json({ error: error.message }, 413, minuteHeaders(perMinute.remaining));
    }
    if (error instanceof UnsupportedMediaTypeError) {
      return json({ error: error.message }, 415, minuteHeaders(perMinute.remaining));
    }
    return json({ error: "Invalid request body." }, 400, minuteHeaders(perMinute.remaining));
  }

  const url = (body as { url?: unknown } | null)?.url;
  if (!url || typeof url !== "string") {
    return json(
      { error: "A 'url' field is required." },
      400,
      minuteHeaders(perMinute.remaining)
    );
  }
  if (url.length > MAX_URL_LENGTH) {
    return json({ error: "That URL is too long to audit." }, 400, minuteHeaders(perMinute.remaining));
  }

  let target: string;
  try {
    target = await assertPublicHttpUrl(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "That URL can't be audited.";
    return json({ error: message }, 400, minuteHeaders(perMinute.remaining));
  }

  try {
    const result = await runAudit(target);
    return json(result, 200, minuteHeaders(perMinute.remaining));
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      // A redirect tried to leave the public network. Keep the reason generic
      // so the endpoint can't be used to probe for internal hosts.
      return json({ error: "That URL redirects to an address that can't be audited." }, 400);
    }

    // Don't return raw socket/DNS errors: they can disclose internal
    // hostnames, ports, or network reachability.
    console.error(
      "[audit] scan failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      {
        error:
          "Couldn't fetch that URL. Check that the site is online and publicly reachable.",
      },
      502
    );
  }
}
