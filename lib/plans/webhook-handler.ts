import { NextResponse } from "next/server";
import { resolveUidByEmail } from "@/lib/admin/users";
import {
  parseLemonWebhook,
  readLemonWebhookSecret,
  resolveLemonEventId,
  verifyLemonSignature,
} from "@/lib/plans/lemonsqueezy";
import {
  parseKelviqWebhook,
  readKelviqWebhookSecret,
  resolveKelviqEventId,
  verifyKelviqSignature,
} from "@/lib/plans/kelviq";
import { applyUserPlanChange } from "@/lib/plans/user-plan";
import {
  claimWebhookEvent,
  type WebhookProvider,
} from "@/lib/plans/webhook-store";

/**
 * Shared webhook receiver for Kelviq and the legacy Lemon Squeezy endpoint.
 *
 * Order of checks:
 * 1. Resolve provider (explicit for `/api/webhooks/kelviq`; header/secret
 *    aware for the legacy `/api/webhooks/lemonsqueezy` endpoint).
 * 2. Require the provider signing secret (503 otherwise).
 * 3. Verify the raw-body signature before any JSON parsing (401 on mismatch,
 *    including unsigned endpoint probes).
 * 4. Kelviq `test: true` deliveries return 200 without side effects or claims.
 * 5. Claim the event ID in Firestore (+ optional Upstash Redis).
 * 6. Map the event to a plan entitlement and write Firestore.
 *
 * Duplicate deliveries return 200 with `duplicate: true` without re-applying
 * the entitlement. Failed applications release the claim so the provider can
 * retry safely.
 */

const MAX_WEBHOOK_BYTES = 512 * 1024;

export type WebhookRouteMode = WebhookProvider | "auto";

function json(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function header(request: Request, name: string): string | null {
  return request.headers.get(name);
}

function hasKelviqHeaders(request: Request): boolean {
  return Boolean(
    header(request, "webhook-id")?.trim() ||
      header(request, "webhook-timestamp")?.trim() ||
      header(request, "webhook-signature")?.trim()
  );
}

function resolveProvider(
  request: Request,
  mode: WebhookRouteMode
): WebhookProvider | null {
  if (mode !== "auto") return mode;
  if (hasKelviqHeaders(request)) return "kelviq";
  if (readLemonWebhookSecret()) return "lemonsqueezy";
  if (readKelviqWebhookSecret()) return "kelviq";
  return null;
}

async function readRawBody(request: Request): Promise<
  | { ok: true; rawBody: string }
  | { ok: false; response: NextResponse }
> {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return {
      ok: false,
      response: json(
        { error: "Couldn't read the webhook body.", code: "invalid_body" },
        400
      ),
    };
  }
  if (rawBody.length > MAX_WEBHOOK_BYTES) {
    return {
      ok: false,
      response: json(
        { error: "Webhook payload is too large.", code: "payload_too_large" },
        413
      ),
    };
  }
  return { ok: true, rawBody };
}

function invalidSignature(): NextResponse {
  return json({ error: "Invalid webhook signature.", code: "invalid_signature" }, 401);
}

function invalidJson(): NextResponse {
  return json({ error: "Webhook body must be valid JSON.", code: "invalid_json" }, 400);
}

type NormalizedEntitlement = {
  eventName: string;
  uid: string;
  email: string;
  plan: "free" | "growth" | "pro";
  planExpiresAt: number | null;
};

type NormalizedParseResult =
  | ({ kind: "entitlement" } & NormalizedEntitlement)
  | { kind: "ignore"; eventName: string; reason: string }
  | {
      kind: "error";
      eventName: string;
      status: 400 | 422;
      code: string;
      error: string;
    };

function parseEvent(
  provider: WebhookProvider,
  payload: unknown
): NormalizedParseResult {
  if (provider === "kelviq") {
    const parsed = parseKelviqWebhook(payload, Date.now());
    if (parsed.kind === "entitlement") {
      return {
        kind: "entitlement",
        eventName: parsed.eventName,
        uid: parsed.uid,
        email: parsed.email,
        plan: parsed.plan,
        planExpiresAt: parsed.planExpiresAt,
      };
    }
    if (parsed.kind === "test") {
      // Test events are intercepted before claiming; treat a defensive repeat
      // as an ignored event so they can never mutate an entitlement.
      return {
        kind: "ignore",
        eventName: parsed.eventName,
        reason: "test_event",
      };
    }
    return parsed;
  }

  const parsed = parseLemonWebhook(payload, Date.now());
  if (parsed.kind === "entitlement") {
    return {
      kind: "entitlement",
      eventName: parsed.eventName,
      uid: parsed.uid,
      email: "",
      plan: parsed.plan,
      planExpiresAt: parsed.planExpiresAt,
    };
  }
  return parsed;
}

export async function handleWebhookRequest(
  request: Request,
  mode: WebhookRouteMode
): Promise<NextResponse> {
  const provider = resolveProvider(request, mode);
  if (!provider) {
    console.error("[webhooks] no webhook signing secret is configured");
    return json(
      {
        error: "Webhook signing is not configured on this deployment.",
        code: "webhook_not_configured",
      },
      503
    );
  }

  const secret =
    provider === "kelviq" ? readKelviqWebhookSecret() : readLemonWebhookSecret();
  if (!secret) {
    console.error(
      `[webhooks/${provider}] ${
        provider === "kelviq" ? "KELVIQ_WEBHOOK_SECRET" : "LEMONSQUEEZY_WEBHOOK_SECRET"
      } is not configured`
    );
    return json(
      {
        error: `${
          provider === "kelviq" ? "Kelviq" : "Lemon Squeezy"
        } webhook is not configured on this deployment.`,
        code: "webhook_not_configured",
      },
      503
    );
  }

  const body = await readRawBody(request);
  if (!body.ok) return body.response;
  const { rawBody } = body;

  if (provider === "kelviq") {
    const verified = verifyKelviqSignature(
      rawBody,
      {
        id: header(request, "webhook-id"),
        timestamp: header(request, "webhook-timestamp"),
        signature: header(request, "webhook-signature"),
      },
      secret
    );
    if (!verified) return invalidSignature();
  } else if (
    !verifyLemonSignature(rawBody, header(request, "x-signature"), secret)
  ) {
    return invalidSignature();
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return invalidJson();
  }

  const eventId =
    provider === "kelviq"
      ? resolveKelviqEventId(rawBody, payload, header(request, "webhook-id"))
      : resolveLemonEventId(
          rawBody,
          payload,
          header(request, "x-event-id") ?? header(request, "x-lemonsqueezy-event-id")
        );

  if (provider === "kelviq") {
    const testCheck = parseKelviqWebhook(payload, Date.now());
    if (testCheck.kind === "test") {
      return json(
        {
          ok: true,
          received: true,
          duplicate: false,
          test: true,
          eventId,
          eventName: testCheck.eventName,
        },
        200
      );
    }
  }

  const claim =
    provider === "kelviq"
      ? await claimWebhookEvent(eventId, { provider: "kelviq" })
      : await claimWebhookEvent(eventId);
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
    const parsed = parseEvent(provider, payload);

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

    let uid = parsed.uid;
    if (!uid && parsed.email) {
      const lookup = await resolveUidByEmail(parsed.email);
      if (!lookup.ok) {
        await claim.release();
        return json(
          { error: lookup.error, code: lookup.code, eventName: parsed.eventName },
          lookup.status
        );
      }
      uid = lookup.uid;
    }
    if (!uid) {
      await claim.release();
      return json(
        {
          error:
            "Webhook payload is missing the account uid in metadata or customer.customer_id.",
          code: "missing_uid",
          eventName: parsed.eventName,
        },
        400
      );
    }

    const result = await applyUserPlanChange({
      uid,
      plan: parsed.plan,
      planExpiresAt: parsed.planExpiresAt,
      billingProvider: provider,
      actor: `${provider}_webhook`,
      source: `${provider}_webhook`,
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
      `[webhooks/${provider}] handling failed:`,
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't process the webhook right now.", code: "webhook_failed" },
      503
    );
  }
}
