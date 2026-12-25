import { NextResponse } from "next/server";
import {
  parseLemonWebhook,
  readLemonWebhookSecret,
  resolveLemonEventId,
  verifyLemonSignature,
} from "@/lib/plans/lemonsqueezy";
import {
  applyUserPlanChange,
} from "@/lib/plans/user-plan";
import { claimWebhookEvent } from "@/lib/plans/webhook-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_WEBHOOK_BYTES = 512 * 1024;

function json(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Lemon Squeezy webhook receiver.
 *
 * Order of checks:
 * 1. Signing secret configured (503 otherwise).
 * 2. Raw-body HMAC-SHA256 signature in `X-Signature` (401 on mismatch).
 * 3. Event-ID idempotency claim in Firestore (+ optional Upstash Redis).
 * 4. Map subscription/order event to a plan entitlement and write Firestore.
 *
 * Duplicate deliveries return 200 with `duplicate: true` without re-applying
 * the entitlement. Failed applications release the claim so the provider can
 * retry safely.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const secret = readLemonWebhookSecret();
  if (!secret) {
    console.error("[webhooks/lemonsqueezy] LEMONSQUEEZY_WEBHOOK_SECRET is not configured");
    return json(
      {
        error: "Lemon Squeezy webhook is not configured on this deployment.",
        code: "webhook_not_configured",
      },
      503
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json({ error: "Couldn't read the webhook body.", code: "invalid_body" }, 400);
  }
  if (rawBody.length > MAX_WEBHOOK_BYTES) {
    return json({ error: "Webhook payload is too large.", code: "payload_too_large" }, 413);
  }

  const signature = request.headers.get("x-signature");
  if (!verifyLemonSignature(rawBody, signature, secret)) {
    return json({ error: "Invalid webhook signature.", code: "invalid_signature" }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Webhook body must be valid JSON.", code: "invalid_json" }, 400);
  }

  const eventId = resolveLemonEventId(
    rawBody,
    payload,
    request.headers.get("x-event-id") ?? request.headers.get("x-lemonsqueezy-event-id")
  );

  const claim = await claimWebhookEvent(eventId);
  if (claim.status === "unavailable") {
    return json(
      {
        error: "Webhook storage isn't configured on this deployment.",
        code: "webhook_store_unavailable",
      },
      503
    );
  }
  if (claim.status === "duplicate") {
    return json({ ok: true, received: true, duplicate: true, eventId }, 200);
  }

  try {
    const parsed = parseLemonWebhook(payload, Date.now());

    if (parsed.kind === "ignore") {
      await claim.complete({
        eventName: parsed.eventName,
        outcome: "ignored",
        reason: parsed.reason,
      });
      return json(
        {
          ok: true,
          received: true,
          duplicate: false,
          ignored: true,
          eventId,
          eventName: parsed.eventName,
          reason: parsed.reason,
        },
        200
      );
    }

    if (parsed.kind === "error") {
      await claim.release();
      return json(
        { error: parsed.error, code: parsed.code, eventName: parsed.eventName },
        parsed.status
      );
    }

    const result = await applyUserPlanChange({
      uid: parsed.uid,
      plan: parsed.plan,
      planExpiresAt: parsed.planExpiresAt,
      billingProvider: "lemonsqueezy",
      actor: "lemonsqueezy_webhook",
      source: "lemonsqueezy_webhook",
      action: parsed.plan === "free" ? "downgrade" : "webhook",
      eventId,
    });

    if (!result.ok) {
      await claim.release();
      return json({ error: result.error, code: result.code }, result.status);
    }

    await claim.complete({
      eventName: parsed.eventName,
      outcome: "applied",
      uid: result.uid,
      plan: result.plan,
      planExpiresAt: result.planExpiresAt,
      logId: result.logId,
    });

    return json(
      {
        ok: true,
        received: true,
        duplicate: false,
        eventId,
        eventName: parsed.eventName,
        uid: result.uid,
        plan: result.plan,
        planExpiresAt: result.planExpiresAt,
        billingProvider: result.billingProvider,
        logId: result.logId,
      },
      200
    );
  } catch (error) {
    await claim.release();
    console.error(
      "[webhooks/lemonsqueezy] handling failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't process the webhook right now.", code: "webhook_failed" },
      503
    );
  }
}
