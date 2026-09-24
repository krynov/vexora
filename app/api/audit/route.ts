import { NextResponse } from "next/server";
import { runAudit } from "@/lib/audit/engine";

// DNS + TLS checks need Node's built-in modules — not available on Edge.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // TODO: enforce real auth here once a provider is wired, e.g. with NextAuth:
  //   const session = await getServerSession(authOptions);
  //   if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  // Without this, the client-side sign-in gate on the homepage is just UX —
  // anyone could still POST here directly. Don't ship to real users until
  // this check is in.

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

  try {
    const result = await runAudit(url);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: `Couldn't reach that URL: ${message}` },
      { status: 502 }
    );
  }
}