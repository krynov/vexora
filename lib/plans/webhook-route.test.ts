import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAY_MS } from "./config";
import { signLemonWebhook } from "./lemonsqueezy";

const claimMock = vi.hoisted(() => vi.fn());
const applyPlanMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/webhook-store", () => ({
  claimWebhookEvent: claimMock,
}));

vi.mock("@/lib/plans/user-plan", () => ({
  applyUserPlanChange: applyPlanMock,
}));

import { POST } from "@/app/api/webhooks/lemonsqueezy/route";

const SECRET = "test-webhook-secret";
const NOW = Date.now();
const FUTURE_ISO = new Date(NOW + 20 * DAY_MS).toISOString();

function claim(overrides: Record<string, unknown> = {}) {
  const complete = vi.fn().mockResolvedValue(undefined);
  const release = vi.fn().mockResolvedValue(undefined);
  return {
    status: "claimed" as const,
    backend: "firestore" as const,
    storageId: "storage-id",
    complete,
    release,
    ...overrides,
  };
}

function payload(
  options: {
    eventName?: string;
    eventId?: string | null;
    uid?: string | null;
    plan?: string | null;
    attributes?: Record<string, unknown>;
  } = {}
) {
  const custom: Record<string, unknown> = {
    plan: options.plan === undefined ? "growth" : options.plan,
  };
  if (options.uid !== null) custom.uid = options.uid ?? "user-123";
  return {
    meta: {
      event_name: options.eventName ?? "subscription_created",
      ...(options.eventId === null ? {} : { event_id: options.eventId ?? "evt-1" }),
      custom_data: custom,
    },
    data: {
      type: "subscriptions",
      id: "sub-1",
      attributes: {
        status: "active",
        renews_at: FUTURE_ISO,
        ends_at: null,
        ...options.attributes,
      },
    },
  };
}

function signedRequest(
  body: Record<string, unknown> | string,
  options: {
    signature?: string | null;
    secret?: string;
    eventId?: string;
  } = {}
): Request {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const headers = new Headers({ "content-type": "application/json" });
  const signature =
    options.signature === undefined
      ? signLemonWebhook(raw, options.secret ?? SECRET)
      : options.signature;
  if (signature !== null) headers.set("x-signature", signature);
  if (options.eventId) headers.set("x-event-id", options.eventId);
  return new Request("https://vexora.test/api/webhooks/lemonsqueezy", {
    method: "POST",
    headers,
    body: raw,
  });
}

const original = {
  secret: process.env.LEMONSQUEEZY_WEBHOOK_SECRET,
  altSecret: process.env.LEMON_SQUEEZY_WEBHOOK_SECRET,
  growthVariant: process.env.LEMONSQUEEZY_GROWTH_VARIANT_ID,
  proVariant: process.env.LEMONSQUEEZY_PRO_VARIANT_ID,
};

beforeEach(() => {
  process.env.LEMONSQUEEZY_WEBHOOK_SECRET = SECRET;
  delete process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  delete process.env.LEMONSQUEEZY_GROWTH_VARIANT_ID;
  delete process.env.LEMONSQUEEZY_PRO_VARIANT_ID;
  claimMock.mockReset();
  claimMock.mockResolvedValue(claim());
  applyPlanMock.mockReset();
  applyPlanMock.mockImplementation(async (input: { plan: string; uid: string }) => ({
    ok: true,
    uid: input.uid,
    action: input.plan === "free" ? "downgrade" : "webhook",
    plan: input.plan,
    planExpiresAt: input.plan === "free" ? null : Date.parse(FUTURE_ISO),
    billingProvider: input.plan === "free" ? "none" : "lemonsqueezy",
    logId: "log-1",
  }));
});

afterEach(() => {
  if (original.secret === undefined) delete process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  else process.env.LEMONSQUEEZY_WEBHOOK_SECRET = original.secret;
  if (original.altSecret === undefined) delete process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  else process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = original.altSecret;
  if (original.growthVariant === undefined) delete process.env.LEMONSQUEEZY_GROWTH_VARIANT_ID;
  else process.env.LEMONSQUEEZY_GROWTH_VARIANT_ID = original.growthVariant;
  if (original.proVariant === undefined) delete process.env.LEMONSQUEEZY_PRO_VARIANT_ID;
  else process.env.LEMONSQUEEZY_PRO_VARIANT_ID = original.proVariant;
});

describe("POST /api/webhooks/lemonsqueezy configuration and signatures", () => {
  it("returns 503 when the signing secret is not configured", async () => {
    delete process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
    delete process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
    const response = await POST(signedRequest(payload()));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "webhook_not_configured" });
    expect(claimMock).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("accepts the alternate secret env name", async () => {
    delete process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
    process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = "alt-secret";
    const response = await POST(signedRequest(payload(), { secret: "alt-secret" }));
    expect(response.status).toBe(200);
  });

  it("returns 401 for a missing or invalid signature before claiming the event", async () => {
    const missing = await POST(signedRequest(payload(), { signature: null }));
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ code: "invalid_signature" });

    const wrong = await POST(
      signedRequest(payload(), { signature: signLemonWebhook("other body", SECRET) })
    );
    expect(wrong.status).toBe(401);
    expect(claimMock).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid JSON even with a valid signature", async () => {
    const response = await POST(signedRequest("{not-json"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_json" });
    expect(claimMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/webhooks/lemonsqueezy entitlement updates", () => {
  it("applies a verified subscription to Firestore and records idempotency completion", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await POST(signedRequest(payload(), { eventId: "header-evt" }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      ok: true,
      received: true,
      duplicate: false,
      eventId: "header-evt",
      eventName: "subscription_created",
      uid: "user-123",
      plan: "growth",
      billingProvider: "lemonsqueezy",
      logId: "log-1",
    });
    expect(claimMock).toHaveBeenCalledWith("header-evt");
    expect(applyPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: "user-123",
        plan: "growth",
        planExpiresAt: Date.parse(FUTURE_ISO),
        billingProvider: "lemonsqueezy",
        actor: "lemonsqueezy_webhook",
        source: "lemonsqueezy_webhook",
        eventId: "header-evt",
        action: "webhook",
      })
    );
    expect(claimState.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "subscription_created",
        outcome: "applied",
        uid: "user-123",
        plan: "growth",
        logId: "log-1",
      })
    );
    expect(claimState.release).not.toHaveBeenCalled();
  });

  it("maps a one-time order_created event to a 30-day Standard window", async () => {
    const before = Date.now();
    const response = await POST(
      signedRequest(
        payload({
          eventName: "order_created",
          attributes: { status: "paid" },
        })
      )
    );
    expect(response.status).toBe(200);
    const args = applyPlanMock.mock.calls[0][0] as {
      plan: string;
      planExpiresAt: number;
      action: string;
    };
    expect(args.plan).toBe("growth");
    expect(args.planExpiresAt).toBeGreaterThanOrEqual(before + 30 * DAY_MS - 1_000);
    expect(args.planExpiresAt).toBeLessThanOrEqual(Date.now() + 30 * DAY_MS + 1_000);
  });

  it("downgrades to free on subscription_expired", async () => {
    const response = await POST(
      signedRequest(
        payload({
          eventName: "subscription_expired",
          attributes: { status: "expired" },
        })
      )
    );
    expect(response.status).toBe(200);
    expect(applyPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: "user-123",
        plan: "free",
        planExpiresAt: null,
        action: "downgrade",
      })
    );
  });

  it("returns 200 duplicate:true without applying when the event was already claimed", async () => {
    claimMock.mockResolvedValue({
      status: "duplicate",
      backend: "firestore",
      storageId: "storage-id",
    });
    const response = await POST(signedRequest(payload(), { eventId: "dup-evt" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      duplicate: true,
      eventId: "dup-evt",
    });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 200 ignored for unsupported events and completes the claim", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await POST(
      signedRequest(payload({ eventName: "affiliate_created", eventId: "evt-ignore" }))
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      ignored: true,
      reason: "unsupported_event",
      eventName: "affiliate_created",
    });
    expect(applyPlanMock).not.toHaveBeenCalled();
    expect(claimState.complete).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "ignored", reason: "unsupported_event" })
    );
  });

  it("returns 503 when webhook storage is unavailable", async () => {
    claimMock.mockResolvedValue({ status: "unavailable", storageId: "storage-id" });
    const response = await POST(signedRequest(payload()));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "webhook_store_unavailable" });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("releases the claim and returns 400 when the account uid is missing", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await POST(signedRequest(payload({ uid: null })));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "missing_uid" });
    expect(applyPlanMock).not.toHaveBeenCalled();
    expect(claimState.release).toHaveBeenCalledOnce();
    expect(claimState.complete).not.toHaveBeenCalled();
  });

  it("releases the claim and returns 422 when no plan can be resolved", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await POST(
      signedRequest(payload({ eventName: "subscription_updated", plan: null }))
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "missing_plan" });
    expect(claimState.release).toHaveBeenCalledOnce();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("releases the claim when the Firestore entitlement write fails", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    applyPlanMock.mockResolvedValue({
      ok: false,
      status: 503,
      code: "plan_update_failed",
      error: "Couldn't update the plan right now. Try again.",
    });
    const response = await POST(signedRequest(payload()));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "plan_update_failed" });
    expect(claimState.release).toHaveBeenCalledOnce();
    expect(claimState.complete).not.toHaveBeenCalled();
  });

  it("uses the payload event id when no header event id is provided", async () => {
    await POST(signedRequest(payload({ eventId: "body-evt" })));
    expect(claimMock).toHaveBeenCalledWith("body-evt");
  });

  it("falls back to a deterministic raw-body hash when no event id exists", async () => {
    const requestPayload = payload({ eventId: null });
    const first = await POST(signedRequest(requestPayload));
    expect(first.status).toBe(200);
    const firstEventId = claimMock.mock.calls[0][0] as string;
    expect(firstEventId).toMatch(/^sha256:[a-f0-9]{64}$/);

    await POST(signedRequest(requestPayload));
    expect(claimMock.mock.calls[1][0]).toBe(firstEventId);
  });
});
