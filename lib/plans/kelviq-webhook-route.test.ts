import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAY_MS } from "./config";
import { signKelviqWebhook } from "./kelviq";

const claimMock = vi.hoisted(() => vi.fn());
const applyPlanMock = vi.hoisted(() => vi.fn());
const resolveUidMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/plans/webhook-store", () => ({
  claimWebhookEvent: claimMock,
}));

vi.mock("@/lib/plans/user-plan", () => ({
  applyUserPlanChange: applyPlanMock,
}));

vi.mock("@/lib/admin/users", () => ({
  resolveUidByEmail: resolveUidMock,
}));

import { POST as postKelviq } from "@/app/api/webhooks/kelviq/route";
import { POST as postLegacy } from "@/app/api/webhooks/lemonsqueezy/route";

const SECRET = "kq_whsec_route_secret";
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

function kelviqPayload(options: {
  id?: string;
  type?: string;
  test?: boolean;
  object?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
} = {}) {
  return {
    id: options.id ?? "evt_kq_1",
    type: options.type ?? "subscription.created",
    created_at: new Date(NOW).toISOString(),
    ...(options.test === undefined ? {} : { test: options.test }),
    data: {
      object: {
        id: "sub_1",
        status: "active",
        customer: {
          id: "kq_customer_uuid",
          customer_id: "user-123",
          email: "Buyer@Example.com",
        },
        plan: { identifier: "standard-monthly", name: "Standard Monthly" },
        product: { name: "Vexora Standard" },
        billing_period_end_time: FUTURE_ISO,
        end_date: null,
        ...options.object,
      },
      ...(options.metadata ? { metadata: options.metadata } : {}),
    },
  };
}

function signedKelviqRequest(
  path: string,
  body: Record<string, unknown> | string,
  options: {
    id?: string;
    timestamp?: string | number;
    signature?: string | null;
    secret?: string;
    signedBody?: string;
  } = {}
): Request {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const signedRaw = options.signedBody ?? raw;
  const id = options.id ?? "msg_route_1";
  const timestamp = String(
    options.timestamp ?? Math.floor(Date.now() / 1_000)
  );
  const headers = new Headers({ "content-type": "application/json" });
  headers.set("webhook-id", id);
  headers.set("webhook-timestamp", timestamp);
  const signature =
    options.signature === undefined
      ? `v1,${signKelviqWebhook(id, timestamp, signedRaw, options.secret ?? SECRET)}`
      : options.signature;
  if (signature !== null) headers.set("webhook-signature", signature);
  return new Request(`https://vexora.test${path}`, {
    method: "POST",
    headers,
    body: raw,
  });
}

function unsignedProbe(path: string): Request {
  return new Request(`https://vexora.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "",
  });
}

const original = {
  kelviq: process.env.KELVIQ_WEBHOOK_SECRET,
  lemon: process.env.LEMONSQUEEZY_WEBHOOK_SECRET,
  lemonAlt: process.env.LEMON_SQUEEZY_WEBHOOK_SECRET,
};

beforeEach(() => {
  process.env.KELVIQ_WEBHOOK_SECRET = SECRET;
  delete process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  delete process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  claimMock.mockReset();
  claimMock.mockResolvedValue(claim());
  applyPlanMock.mockReset();
  applyPlanMock.mockImplementation(async (input: {
    uid: string;
    plan: string;
    planExpiresAt: number | null;
    billingProvider: string;
    action: string;
  }) => ({
    ok: true,
    uid: input.uid,
    action: input.action,
    plan: input.plan,
    planExpiresAt: input.plan === "free" ? null : input.planExpiresAt,
    billingProvider: input.plan === "free" ? "none" : input.billingProvider,
    logId: "log-1",
  }));
  resolveUidMock.mockReset();
});

afterEach(() => {
  if (original.kelviq === undefined) delete process.env.KELVIQ_WEBHOOK_SECRET;
  else process.env.KELVIQ_WEBHOOK_SECRET = original.kelviq;
  if (original.lemon === undefined) delete process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  else process.env.LEMONSQUEEZY_WEBHOOK_SECRET = original.lemon;
  if (original.lemonAlt === undefined) delete process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  else process.env.LEMON_SQUEEZY_WEBHOOK_SECRET = original.lemonAlt;
});

describe("Kelviq webhook configuration and signature checks", () => {
  it("returns 401 for the unsigned dashboard verification probe once the secret is configured", async () => {
    for (const [path, handler] of [
      ["/api/webhooks/kelviq", postKelviq],
      ["/api/webhooks/lemonsqueezy", postLegacy],
    ] as const) {
      const response = await handler(unsignedProbe(path));
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ code: "invalid_signature" });
    }
    expect(claimMock).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 503 webhook_not_configured when no signing secret is configured", async () => {
    delete process.env.KELVIQ_WEBHOOK_SECRET;
    const kelviq = await postKelviq(unsignedProbe("/api/webhooks/kelviq"));
    expect(kelviq.status).toBe(503);
    expect(await kelviq.json()).toMatchObject({ code: "webhook_not_configured" });

    const legacy = await postLegacy(unsignedProbe("/api/webhooks/lemonsqueezy"));
    expect(legacy.status).toBe(503);
    expect(await legacy.json()).toMatchObject({ code: "webhook_not_configured" });
    expect(claimMock).not.toHaveBeenCalled();
  });

  it("returns 503 on the dedicated route only when the Kelviq secret is missing", async () => {
    delete process.env.KELVIQ_WEBHOOK_SECRET;
    process.env.LEMONSQUEEZY_WEBHOOK_SECRET = "lemon_secret";
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload())
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "webhook_not_configured" });
  });

  it("rejects missing, wrong, tampered and stale signatures before claiming", async () => {
    const body = kelviqPayload();
    const missing = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", body, { signature: null })
    );
    expect(missing.status).toBe(401);

    const wrong = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", body, { secret: "other-secret" })
    );
    expect(wrong.status).toBe(401);

    const tampered = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", `${JSON.stringify(body)} `, {
        signedBody: JSON.stringify(body),
      })
    );
    expect(tampered.status).toBe(401);

    const staleTimestamp = Math.floor(Date.now() / 1_000) - 301;
    const stale = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", body, { timestamp: staleTimestamp })
    );
    expect(stale.status).toBe(401);

    const invalidJson = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", "{not-json")
    );
    expect(invalidJson.status).toBe(400);
    expect(await invalidJson.json()).toMatchObject({ code: "invalid_json" });

    expect(claimMock).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });
});

describe("Kelviq test deliveries and entitlement updates", () => {
  it("returns 200 for test:true deliveries without claiming or applying anything", async () => {
    claimMock.mockResolvedValue({ status: "unavailable", storageId: "storage-id" });
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload({ test: true }))
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      received: true,
      duplicate: false,
      test: true,
      eventId: "msg_route_1",
      eventName: "subscription.created",
    });
    expect(claimMock).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("applies a verified Standard subscription and records the Kelviq source", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload())
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      received: true,
      duplicate: false,
      eventId: "msg_route_1",
      eventName: "subscription.created",
      uid: "user-123",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
      billingProvider: "kelviq",
      logId: "log-1",
    });
    expect(claimMock).toHaveBeenCalledWith("msg_route_1", { provider: "kelviq" });
    expect(applyPlanMock).toHaveBeenCalledWith({
      uid: "user-123",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
      billingProvider: "kelviq",
      actor: "kelviq_webhook",
      source: "kelviq_webhook",
      action: "webhook",
      eventId: "msg_route_1",
    });
    expect(claimState.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "subscription.created",
        outcome: "applied",
        uid: "user-123",
        plan: "growth",
        logId: "log-1",
      })
    );
    expect(claimState.release).not.toHaveBeenCalled();
  });

  it("auto-detects Kelviq on the legacy /api/webhooks/lemonsqueezy path even when both secrets exist", async () => {
    process.env.LEMONSQUEEZY_WEBHOOK_SECRET = "lemon_secret";
    const response = await postLegacy(
      signedKelviqRequest("/api/webhooks/lemonsqueezy", kelviqPayload())
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      eventName: "subscription.created",
      plan: "growth",
      billingProvider: "kelviq",
    });
    expect(claimMock).toHaveBeenCalledWith("msg_route_1", { provider: "kelviq" });
    expect(applyPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({
        billingProvider: "kelviq",
        actor: "kelviq_webhook",
        source: "kelviq_webhook",
      })
    );
  });

  it("maps a full refund to Free with a downgrade action", async () => {
    const response = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({
          type: "order.refunded",
          object: { status: "REFUNDED", subscription_id: "sub_1" },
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
        billingProvider: "kelviq",
      })
    );
  });

  it("returns 200 ignored for unsupported events and completes the claim", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    const response = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({ type: "customer.created" })
      )
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      ignored: true,
      reason: "unsupported_event",
      eventName: "customer.created",
    });
    expect(applyPlanMock).not.toHaveBeenCalled();
    expect(claimState.complete).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "ignored", reason: "unsupported_event" })
    );
  });

  it("returns 200 duplicate:true without applying when the event was already claimed", async () => {
    claimMock.mockResolvedValue({
      status: "duplicate",
      backend: "firestore",
      storageId: "storage-id",
    });
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload())
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      duplicate: true,
      eventId: "msg_route_1",
    });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("returns 503 when webhook storage is unavailable", async () => {
    claimMock.mockResolvedValue({ status: "unavailable", storageId: "storage-id" });
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload())
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "webhook_store_unavailable" });
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("resolves the Firebase uid by email when customer.customer_id is absent", async () => {
    resolveUidMock.mockResolvedValue({ ok: true, uid: "user-by-email" });
    const response = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({
          object: {
            customer: { id: "kq_customer_uuid", email: "Owner@Example.com" },
          },
        })
      )
    );
    expect(response.status).toBe(200);
    expect(resolveUidMock).toHaveBeenCalledWith("owner@example.com");
    expect(applyPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({ uid: "user-by-email" })
    );
  });

  it("releases the claim when the email lookup fails", async () => {
    const claimState = claim();
    claimMock.mockResolvedValue(claimState);
    resolveUidMock.mockResolvedValue({
      ok: false,
      status: 404,
      code: "user_not_found",
      error: "No Vexora account uses that email address.",
    });
    const response = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({
          object: { customer: { id: "kq_customer_uuid", email: "ghost@example.com" } },
        })
      )
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "user_not_found" });
    expect(claimState.release).toHaveBeenCalledOnce();
    expect(claimState.complete).not.toHaveBeenCalled();
    expect(applyPlanMock).not.toHaveBeenCalled();
  });

  it("releases the claim and returns 400/422 for malformed payloads", async () => {
    const missingIdentity = claim();
    claimMock.mockResolvedValue(missingIdentity);
    const missingUid = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({
          object: { customer: { id: "kq_customer_uuid", email: "" } },
        })
      )
    );
    expect(missingUid.status).toBe(400);
    expect(await missingUid.json()).toMatchObject({ code: "missing_uid" });
    expect(missingIdentity.release).toHaveBeenCalledOnce();

    const missingPlanClaim = claim();
    claimMock.mockResolvedValue(missingPlanClaim);
    const missingPlan = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({ object: { plan: null, product: null } })
      )
    );
    expect(missingPlan.status).toBe(422);
    expect(await missingPlan.json()).toMatchObject({ code: "missing_plan" });
    expect(missingPlanClaim.release).toHaveBeenCalledOnce();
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
    const response = await postKelviq(
      signedKelviqRequest("/api/webhooks/kelviq", kelviqPayload())
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "plan_update_failed" });
    expect(claimState.release).toHaveBeenCalledOnce();
    expect(claimState.complete).not.toHaveBeenCalled();
  });

  it("falls back to the payload id when the webhook-id header is too long to be an event id", async () => {
    const longHeaderId = "x".repeat(300);
    const response = await postKelviq(
      signedKelviqRequest(
        "/api/webhooks/kelviq",
        kelviqPayload({ id: "evt_from_body" }),
        { id: longHeaderId }
      )
    );
    expect(response.status).toBe(200);
    expect(claimMock).toHaveBeenCalledWith("evt_from_body", { provider: "kelviq" });
  });
});
