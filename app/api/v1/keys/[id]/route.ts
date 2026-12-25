import { NextResponse } from "next/server";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import { apiJson, enforceApiIpRateLimit } from "@/lib/api-keys/api-guard";
import { isAdminAvailable, revokeApiKey } from "@/lib/api-keys/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  if (!isAdminAvailable()) {
    return apiJson(
      { error: "API keys are not enabled on this deployment yet.", code: "api_disabled" },
      503
    );
  }

  const gate = await enforceApiIpRateLimit(request);
  if (!gate.ok) return gate.response;
  const headers = gate.headers;

  let user;
  try {
    user = await verifyRequestUser(request);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return apiJson({ error: error.message }, error.status, headers);
    }
    return apiJson({ error: "Couldn't verify your session." }, 503, headers);
  }

  const { id } = await params;
  if (!/^[0-9a-f]{16}$/i.test(id)) {
    return apiJson({ error: "Invalid key id." }, 400, headers);
  }

  let revoked = false;
  try {
    revoked = await revokeApiKey(user.uid, id.toLowerCase());
  } catch {
    return apiJson({ error: "API keys are temporarily unavailable." }, 503, headers);
  }
  if (!revoked) {
    return apiJson({ error: "Key not found." }, 404, headers);
  }

  return apiJson({ ok: true }, 200, headers);
}
