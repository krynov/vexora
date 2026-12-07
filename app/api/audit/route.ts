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
  // TODO: enforce real auth here once a provider is wired, e.g. with NextAuth:
  //   const session = await getServerSession(authOptions);
  //   if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  // Without this, the client-side sign-in gate on the homepage is just UX —
  // anyone could still POST here directly. Don't ship to real users until
  // this check is in.

  // Best-effort abuse protection: 10 audits per minute per client.
  const limit = rateLimit(`audit:${clientKey(req)}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many audits in a short time. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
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
