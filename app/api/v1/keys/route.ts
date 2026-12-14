import { NextResponse } from "next/server";
import {
  AuthVerificationError,
  verifyRequestUser,
  type VerifiedUser,
} from "@/lib/auth/token";
import {
  createApiKey,
  isAdminAvailable,
  listApiKeys,
} from "@/lib/api-keys/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_048;

function json(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function requireUser(
  request: Request
): Promise<{ user: VerifiedUser } | { error: NextResponse }> {
  try {
    return { user: await verifyRequestUser(request) };
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return { error: json({ error: error.message }, error.status) };
    }
    console.error(
      "[api/v1/keys] auth failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return { error: json({ error: "Couldn't verify your session." }, 503) };
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!isAdminAvailable()) {
    return json(
      { error: "API keys are not enabled on this deployment yet.", code: "api_disabled" },
      503
    );
  }

  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;

  try {
    const keys = await listApiKeys(auth.user.uid);
    return json({ keys, email: auth.user.email }, 200);
  } catch {
    return json({ error: "API keys are temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!isAdminAvailable()) {
    return json(
      { error: "API keys are not enabled on this deployment yet.", code: "api_disabled" },
      503
    );
  }

  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;

  let existing;
  try {
    existing = await listApiKeys(auth.user.uid);
  } catch {
    return json({ error: "API keys are temporarily unavailable." }, 503);
  }
  if (existing.filter((key) => !key.revokedAt).length >= 10) {
    return json(
      {
        error:
          "You already have 10 active keys. Revoke one before creating another.",
        code: "key_limit",
      },
      409
    );
  }

  let name = "Default key";
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return json({ error: "Request body is too large." }, 413);
    }
    if (raw.trim()) {
      const parsed = JSON.parse(raw) as { name?: unknown };
      if (typeof parsed.name === "string" && parsed.name.trim()) {
        name = parsed.name.trim().slice(0, 60);
      }
    }
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  let created;
  try {
    created = await createApiKey(auth.user.uid, auth.user.email, name);
  } catch {
    return json({ error: "Couldn't create the key. Try again." }, 503);
  }
  if (!created) {
    return json({ error: "Couldn't create the key. Try again." }, 500);
  }

  return json({ key: created }, 201);
}
