import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";
import { assertPublicHttpUrl, rateLimit } from "@/lib/audit/guard";

// DNS + TLS checks need Node's built-in modules — not available on Edge.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_URL_LENGTH = 2048;

function clientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(req: Request) {
  // Access model: the audit endpoint is public and read-only, protected by
  // URL validation (SSRF guard) and request rate limiting. It stores nothing,
  // so there is no tenant data to authorize. When persistent accounts are
  // enabled via Supabase, add a server-side session check here before billing
  // or saving reports to a database.

  // Abuse protection: 10 audits per minute and 100 per day per client. When
  // Upstash is configured this is shared across every serverless instance.
  const perMinute = await rateLimit(`audit:minute:${clientKey(req)}`, 10, 60_000);
  if (!perMinute.allowed) {
    return NextResponse.json(
      {
        error: `You're scanning too fast. Try again in ${perMinute.retryAfter}s — the limit is 10 audits per minute.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(perMinute.retryAfter),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const perDay = await rateLimit(`audit:day:${clientKey(req)}`, 100, 86_400_000);
  if (!perDay.allowed) {
    return NextResponse.json(
      {
        error: "You've reached the daily audit limit for this connection. Try again tomorrow.",
      },
      { status: 429, headers: { "Retry-After": String(perDay.retryAfter) } }
    );
  }

  let url: string | undefined;
  try {
    const body = await req.json();
    url = body?.url;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!url || typeof url !== "string") {
    return NextResponse.json({ error: "A 'url' field is required." }, { status: 400 });
  }
  if (url.length > MAX_URL_LENGTH) {
    return NextResponse.json({ error: "That URL is too long to audit." }, { status: 400 });
  }

  let target: string;
  try {
    target = await assertPublicHttpUrl(url);
  } catch (err) {
    const message = err instanceof Error ? err.message : "That URL can't be audited.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const result = await runAudit(target);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: `Couldn't reach that URL: ${message}` },
      { status: 502 }
    );
  }
}
