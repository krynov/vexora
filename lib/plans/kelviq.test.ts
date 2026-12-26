import { describe, expect, it } from "vitest";
import { DAY_MS, PLAN_ACCESS_DAYS } from "./config";
import {
  extractKelviqEmail,
  extractKelviqUid,
  parseKelviqWebhook,
  readKelviqWebhookSecret,
  resolveKelviqEventId,
  signKelviqWebhook,
  verifyKelviqSignature,
} from "./kelviq";

const SECRET = "kq_whsec_test_secret";
const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const NOW_SECONDS = Math.floor(NOW / 1_000);
const FUTURE_ISO = new Date(NOW + 20 * DAY_MS).toISOString();
const PAST_ISO = new Date(NOW - DAY_MS).toISOString();

type PayloadOptions = {
  id?: string;
  type?: string;
  test?: boolean;
  object?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
};

function payload(options: PayloadOptions = {}): Record<string, unknown> {
  return {
    id: options.id ?? "evt_kelviq_1",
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

describe("Kelviq signature verification", () => {
  it("signs `${id}.${timestamp}.${body}` with HMAC-SHA256 hex and verifies v1 signatures", () => {
    const body = '{"id":"evt_1","type":"test"}';
    const signature = signKelviqWebhook("msg_1", NOW_SECONDS, body, SECRET);
    expect(signature).toMatch(/^[a-f0-9]{64}$/);
    const headers = {
      id: "msg_1",
      timestamp: String(NOW_SECONDS),
      signature: `v1,${signature}`,
    };
    expect(verifyKelviqSignature(body, headers, SECRET, { now: NOW })).toBe(true);
    expect(
      verifyKelviqSignature(body, { ...headers, signature: `v1,${signature.toUpperCase()}` }, SECRET, {
        now: NOW,
      })
    ).toBe(true);
    expect(
      verifyKelviqSignature(
        body,
        { ...headers, signature: `v1,${"0".repeat(64)} v1,${signature}` },
        SECRET,
        { now: NOW }
      )
    ).toBe(true);
  });

  it("rejects tampered bodies, wrong secrets, missing headers and malformed signatures", () => {
    const body = '{"id":"evt_1","type":"test"}';
    const signature = signKelviqWebhook("msg_1", NOW_SECONDS, body, SECRET);
    const headers = {
      id: "msg_1",
      timestamp: String(NOW_SECONDS),
      signature: `v1,${signature}`,
    };
    expect(verifyKelviqSignature(`${body} `, headers, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, id: "msg_2" }, SECRET, { now: NOW })).toBe(false);
    expect(
      verifyKelviqSignature(body, { ...headers, timestamp: String(NOW_SECONDS + 1) }, SECRET, {
        now: NOW,
      })
    ).toBe(false);
    expect(verifyKelviqSignature(body, headers, "wrong-secret", { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, signature: "" }, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, signature: null }, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, id: "" }, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, timestamp: "abc" }, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, { ...headers, signature: `v2,${signature}` }, SECRET, { now: NOW })).toBe(
      false
    );
    expect(verifyKelviqSignature(body, { ...headers, signature: `v1,xyz` }, SECRET, { now: NOW })).toBe(false);
    expect(verifyKelviqSignature(body, headers, "", { now: NOW })).toBe(false);
  });

  it("rejects timestamps outside the replay window", () => {
    const body = "{}";
    const oldTimestamp = NOW_SECONDS - 301;
    const oldSignature = signKelviqWebhook("msg_1", oldTimestamp, body, SECRET);
    expect(
      verifyKelviqSignature(
        body,
        { id: "msg_1", timestamp: String(oldTimestamp), signature: `v1,${oldSignature}` },
        SECRET,
        { now: NOW }
      )
    ).toBe(false);

    const futureTimestamp = NOW_SECONDS + 301;
    const futureSignature = signKelviqWebhook("msg_1", futureTimestamp, body, SECRET);
    expect(
      verifyKelviqSignature(
        body,
        { id: "msg_1", timestamp: String(futureTimestamp), signature: `v1,${futureSignature}` },
        SECRET,
        { now: NOW }
      )
    ).toBe(false);

    const boundaryTimestamp = NOW_SECONDS + 300;
    const boundarySignature = signKelviqWebhook("msg_1", boundaryTimestamp, body, SECRET);
    expect(
      verifyKelviqSignature(
        body,
        { id: "msg_1", timestamp: String(boundaryTimestamp), signature: `v1,${boundarySignature}` },
        SECRET,
        { now: NOW }
      )
    ).toBe(true);
  });

  it("reads and trims KELVIQ_WEBHOOK_SECRET", () => {
    expect(readKelviqWebhookSecret({ KELVIQ_WEBHOOK_SECRET: " kq_whsec_x " })).toBe("kq_whsec_x");
    expect(readKelviqWebhookSecret({ KELVIQ_WEBHOOK_SECRET: "   " })).toBe("");
    expect(readKelviqWebhookSecret({})).toBe("");
  });
});

describe("Kelviq event id and identity extraction", () => {
  it("resolves event ids from the header, payload id, then raw body hash", () => {
    expect(resolveKelviqEventId("{}", { id: "body-id" }, "header-id")).toBe("header-id");
    expect(resolveKelviqEventId("{}", { id: "body-id" })).toBe("body-id");
    const fallback = resolveKelviqEventId('{"x":1}', {});
    expect(fallback).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(resolveKelviqEventId('{"x":1}', {})).toBe(fallback);
  });

  it("extracts the Firebase uid from metadata, custom fields, or customer_id", () => {
    expect(extractKelviqUid(payload({ object: { metadata: { uid: "meta-uid" }, customer: {} } }))).toBe(
      "meta-uid"
    );
    expect(
      extractKelviqUid(payload({ metadata: { firebase_uid: "root-meta-uid" }, object: { customer: {} } }))
    ).toBe("root-meta-uid");
    expect(
      extractKelviqUid(payload({ object: { customer: {}, custom_fields_data: { user_id: "custom-uid" } } }))
    ).toBe("custom-uid");
    expect(extractKelviqUid(payload({ object: { customer: { id: "internal-uuid", customer_id: "client-uid" } } }))).toBe(
      "client-uid"
    );
    expect(extractKelviqUid(payload({ object: { customer: { id: "internal-uuid" } } }))).toBe("");
  });

  it("extracts a lower-cased customer email for fallback lookups", () => {
    expect(extractKelviqEmail(payload())).toBe("buyer@example.com");
    expect(
      extractKelviqEmail(payload({ object: { customer: {}, customer_email: "  Other@Example.COM " } }))
    ).toBe("other@example.com");
    expect(extractKelviqEmail(payload({ object: { customer: {} } }))).toBe("");
  });
});

describe("parseKelviqWebhook", () => {
  it("grants Standard until the end of the billing period on subscription.created", () => {
    const result = parseKelviqWebhook(payload(), NOW);
    expect(result).toEqual({
      kind: "entitlement",
      eventName: "subscription.created",
      uid: "user-123",
      email: "buyer@example.com",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
    });
  });

  it("resolves Pro/Standard from metadata, plan identifiers, plan names and product names", () => {
    expect(
      parseKelviqWebhook(
        payload({ object: { plan: { identifier: "pro-monthly", name: "Pro" } } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "pro" });

    expect(
      parseKelviqWebhook(
        payload({ object: { plan: { name: "Vexora Pro" }, product: { name: "Vexora Standard" } } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "pro" });

    expect(
      parseKelviqWebhook(
        payload({ object: { plan: null, product: { name: "Vexora Standard Monthly" } } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "growth" });

    expect(
      parseKelviqWebhook(
        payload({ metadata: { plan: "pro" }, object: { plan: null, product: null } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "pro" });

    expect(
      parseKelviqWebhook(
        payload({ object: { plan: "standard-monthly", metadata: { tier: "standard" } } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "growth" });
  });

  it("handles subscription.plan_changed, resumed and trial_will_end", () => {
    const changed = parseKelviqWebhook(
      payload({
        type: "subscription.plan_changed",
        object: { status: "active", plan: { identifier: "pro-monthly", name: "Pro" } },
      }),
      NOW
    );
    expect(changed).toMatchObject({
      kind: "entitlement",
      eventName: "subscription.plan_changed",
      plan: "pro",
      planExpiresAt: Date.parse(FUTURE_ISO),
    });

    const resumed = parseKelviqWebhook(
      payload({ type: "subscription.resumed", object: { status: "active" } }),
      NOW
    );
    expect(resumed).toMatchObject({ kind: "entitlement", plan: "growth" });

    const trialEnd = new Date(NOW + 5 * DAY_MS).toISOString();
    const trial = parseKelviqWebhook(
      payload({
        type: "subscription.trial_will_end",
        object: {
          status: "trialing",
          trial_end: trialEnd,
          billing_period_end_time: null,
          end_date: null,
        },
      }),
      NOW
    );
    expect(trial).toMatchObject({
      kind: "entitlement",
      eventName: "subscription.trial_will_end",
      plan: "growth",
      planExpiresAt: Date.parse(trialEnd),
    });
  });

  it("keeps access until end_date when cancellation is scheduled, then downgrades", () => {
    const future = parseKelviqWebhook(
      payload({
        type: "subscription.updated",
        object: { status: "canceled", end_date: FUTURE_ISO },
      }),
      NOW
    );
    expect(future).toEqual({
      kind: "entitlement",
      eventName: "subscription.updated",
      uid: "user-123",
      email: "buyer@example.com",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
    });

    const past = parseKelviqWebhook(
      payload({
        type: "subscription.cancelled",
        object: { status: "canceled", end_date: PAST_ISO },
      }),
      NOW
    );
    expect(past).toMatchObject({ kind: "entitlement", plan: "free", planExpiresAt: null });

    const noDate = parseKelviqWebhook(
      payload({
        type: "subscription.cancelled",
        object: { status: "canceled", end_date: null },
      }),
      NOW
    );
    expect(noDate).toMatchObject({ kind: "entitlement", plan: "free", planExpiresAt: null });
  });

  it("revokes access immediately on subscription.paused and terminal statuses", () => {
    for (const [type, status] of [
      ["subscription.paused", "paused"],
      ["subscription.updated", "paused"],
      ["subscription.updated", "expired"],
      ["subscription.updated", "unpaid"],
      ["subscription.updated", "incomplete_expired"],
    ] as const) {
      const result = parseKelviqWebhook(
        payload({ type, object: { status, end_date: FUTURE_ISO } }),
        NOW
      );
      expect(result).toMatchObject({
        kind: "entitlement",
        eventName: type,
        plan: "free",
        planExpiresAt: null,
      });
    }
  });

  it("ignores pending-payment and superseded subscription updates", () => {
    expect(
      parseKelviqWebhook(payload({ type: "subscription.updated", object: { status: "past_due" } }), NOW)
    ).toEqual({
      kind: "ignore",
      eventName: "subscription.updated",
      reason: "payment_pending",
    });
    expect(
      parseKelviqWebhook(payload({ type: "subscription.updated", object: { status: "incomplete" } }), NOW)
    ).toEqual({
      kind: "ignore",
      eventName: "subscription.updated",
      reason: "payment_pending",
    });
    expect(
      parseKelviqWebhook(payload({ type: "subscription.updated", object: { status: "superseded" } }), NOW)
    ).toEqual({
      kind: "ignore",
      eventName: "subscription.updated",
      reason: "superseded_subscription",
    });
  });

  it("uses the latest future billing or trial date and defaults to 30 days", () => {
    const trialEnd = new Date(NOW + 10 * DAY_MS).toISOString();
    const billingEnd = new Date(NOW + 25 * DAY_MS).toISOString();
    const chosen = parseKelviqWebhook(
      payload({
        object: {
          trial_end: trialEnd,
          billing_period_end_time: billingEnd,
          current_period_end: new Date(NOW + 2 * DAY_MS).toISOString(),
        },
      }),
      NOW
    );
    expect(chosen).toMatchObject({ kind: "entitlement", planExpiresAt: Date.parse(billingEnd) });

    const fallback = parseKelviqWebhook(
      payload({
        object: {
          billing_period_end_time: null,
          trial_end: null,
          current_period_end: null,
          end_date: null,
        },
      }),
      NOW
    );
    expect(fallback).toMatchObject({
      kind: "entitlement",
      plan: "growth",
      planExpiresAt: NOW + PLAN_ACCESS_DAYS * DAY_MS,
    });
  });

  it("grants a one-time COMPLETE order for 30 days and ignores subscription orders", () => {
    const result = parseKelviqWebhook(
      payload({
        type: "order.created",
        object: { status: "COMPLETE", subscription_id: null, metadata: { plan: "growth" } },
      }),
      NOW
    );
    expect(result).toMatchObject({
      kind: "entitlement",
      eventName: "order.created",
      uid: "user-123",
      email: "buyer@example.com",
      plan: "growth",
      planExpiresAt: NOW + PLAN_ACCESS_DAYS * DAY_MS,
    });

    const subscriptionOrder = parseKelviqWebhook(
      payload({
        type: "order.created",
        object: { status: "COMPLETE", subscription_id: "sub_1" },
      }),
      NOW
    );
    expect(subscriptionOrder).toEqual({
      kind: "ignore",
      eventName: "order.created",
      reason: "subscription_order",
    });

    const pending = parseKelviqWebhook(
      payload({ type: "order.created", object: { status: "PENDING", subscription_id: null } }),
      NOW
    );
    expect(pending).toEqual({
      kind: "ignore",
      eventName: "order.created",
      reason: "order_not_complete",
    });
  });

  it("downgrades on full refunds and ignores partial refunds", () => {
    expect(
      parseKelviqWebhook(
        payload({ type: "order.refunded", object: { status: "REFUNDED" } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "free", planExpiresAt: null });

    expect(
      parseKelviqWebhook(
        payload({ type: "order.refunded", object: { status: "PARTIAL_REFUND" } }),
        NOW
      )
    ).toEqual({
      kind: "ignore",
      eventName: "order.refunded",
      reason: "partial_refund",
    });

    expect(
      parseKelviqWebhook(
        payload({ type: "order.updated", object: { status: "REFUNDED", subscription_id: "sub_1" } }),
        NOW
      )
    ).toMatchObject({ kind: "entitlement", plan: "free" });
  });

  it("returns test for test deliveries without side effects", () => {
    expect(parseKelviqWebhook(payload({ test: true }), NOW)).toEqual({
      kind: "test",
      eventName: "subscription.created",
    });
    expect(parseKelviqWebhook({ type: "anything", test: true }, NOW)).toEqual({
      kind: "test",
      eventName: "anything",
    });
  });

  it("ignores unsupported events and returns structured 4xx errors for bad payloads", () => {
    expect(
      parseKelviqWebhook(payload({ type: "customer.created" }), NOW)
    ).toEqual({
      kind: "ignore",
      eventName: "customer.created",
      reason: "unsupported_event",
    });
    expect(parseKelviqWebhook({ data: { object: {} } }, NOW)).toEqual({
      kind: "ignore",
      eventName: "",
      reason: "missing_event_name",
    });

    for (const bad of [null, [], "text"]) {
      expect(parseKelviqWebhook(bad, NOW)).toMatchObject({
        kind: "error",
        status: 400,
        code: "invalid_payload",
      });
    }
    expect(parseKelviqWebhook({ type: "subscription.created", data: {} }, NOW)).toMatchObject({
      kind: "error",
      status: 400,
      code: "invalid_payload",
    });

    expect(
      parseKelviqWebhook(
        payload({ object: { customer: { id: "internal-only", email: "" } } }),
        NOW
      )
    ).toMatchObject({ kind: "error", status: 400, code: "missing_uid" });

    expect(
      parseKelviqWebhook(
        payload({ object: { plan: null, product: null } }),
        NOW
      )
    ).toMatchObject({ kind: "error", status: 422, code: "missing_plan" });
  });

  it("returns the email when no uid is available so the route can resolve it", () => {
    const result = parseKelviqWebhook(
      payload({ object: { customer: { id: "internal-only", email: "Owner@Example.com" } } }),
      NOW
    );
    expect(result).toMatchObject({
      kind: "entitlement",
      uid: "",
      email: "owner@example.com",
    });
  });
});
