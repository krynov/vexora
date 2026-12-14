import { NextResponse } from "next/server";
import { AuthVerificationError, verifyRequestUser } from "@/lib/auth/token";
import { isAdminAvailable, revokeApiKey } from "@/lib/api-keys/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  if (!isAdminAvailable()) {
    return json(
      { error: "API keys are not enabled on this deployment yet.", code: "api_disabled" },
      503
    );
  }

  let user;
  try {
    user = await verifyRequestUser(request);
  } catch (error) {
    if (error instanceof AuthVerificationError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Couldn't verify your session." }, 503);
  }

  const { id } = await params;
  if (!/^[0-9a-f]{16}$/i.test(id)) {
    return json({ error: "Invalid key id." }, 400);
  }

  let revoked = false;
  try {
    revoked = await revokeApiKey(user.uid, id.toLowerCase());
  } catch {
    return json({ error: "API keys are temporarily unavailable." }, 503);
  }
  if (!revoked) {
    return json({ error: "Key not found." }, 404);
  }

  return json({ ok: true }, 200);
}
