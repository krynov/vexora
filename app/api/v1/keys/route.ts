import { NextResponse } from "next/server";
import {
  AuthVerificationError,
  verifyRequestUser,
  type VerifiedUser,
} from "@/lib/auth/token";
import { apiJson, enforceApiIpRateLimit } from "@/lib/api-keys/api-guard";
import {
  createApiKey,
  isAdminAvailable,
  listApiKeys,
} from "@/lib/api-keys/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_048;

function apiDisabled(): NextResponse {
  return apiJson(
    { error: "API keys are not enabled on this deployment yet.", code: "api_disabled" },
    503
  );
}

async function requireUser(
  request: Request,
  rateHeaders: Record<string, string>
): Promise<{ user: VerifiedUser } | { error: NextResponse }> {
  try {
    return { user: await verifyRequestUser(request) };
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return {
        error: apiJson({ error: error.message }, error.status, rateHeaders),
      };
    }
    console.error(
      "[api/v1/keys] auth failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return {
      error: apiJson({ error: "Couldn't verify your session." }, 503, rateHeaders),
    };
  }
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!isAdminAvailable()) return apiDisabled();

  const gate = await enforceApiIpRateLimit(request);
  if (!gate.ok) return gate.response;
  const headers = gate.headers;

  const auth = await requireUser(request, headers);
  if ("error" in auth) return auth.error;

  try {
    const keys = await listApiKeys(auth.user.uid);
    return apiJson({ keys, email: auth.user.email }, 200, headers);
  } catch {
    return apiJson({ error: "API keys are temporarily unavailable." }, 503, headers);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!isAdminAvailable()) return apiDisabled();

  const gate = await enforceApiIpRateLimit(request);
  if (!gate.ok) return gate.response;
  const headers = gate.headers;

  const auth = await requireUser(request, headers);
  if ("error" in auth) return auth.error;

  let existing;
  try {
    existing = await listApiKeys(auth.user.uid);
  } catch {
    return apiJson({ error: "API keys are temporarily unavailable." }, 503, headers);
  }
  if (existing.filter((key) => !key.revokedAt).length >= 10) {
    return apiJson(
      {
        error:
          "You already have 10 active keys. Revoke one before creating another.",
        code: "key_limit",
      },
      409,
      headers
    );
  }

  let name = "Default key";
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return apiJson({ error: "Request body is too large." }, 413, headers);
    }
    if (raw.trim()) {
      const parsed = JSON.parse(raw) as { name?: unknown };
      if (typeof parsed.name === "string" && parsed.name.trim()) {
        name = parsed.name.trim().slice(0, 60);
      }
    }
  } catch {
    return apiJson({ error: "Invalid JSON body." }, 400, headers);
  }

  let created;
  try {
    created = await createApiKey(auth.user.uid, auth.user.email, name);
  } catch {
    return apiJson({ error: "Couldn't create the key. Try again." }, 503, headers);
  }
  if (!created) {
    return apiJson({ error: "Couldn't create the key. Try again." }, 500, headers);
  }

  return apiJson({ key: created }, 201, headers);
}
