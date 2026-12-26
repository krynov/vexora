import { describe, expect, it } from "vitest";
import { DAY_MS, PLAN_ACCESS_DAYS } from "./config";
import {
  extractLemonUid,
  parseLemonWebhook,
  readLemonWebhookSecret,
  resolveLemonEventId,
  signLemonWebhook,
  verifyLemonSignature,
} from "./lemonsqueezy";

const SECRET = "test-webhook-secret";
const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);
const FUTURE_ISO = new Date(NOW + 20 * DAY_MS).toISOString();
const PAST_ISO = new Date(NOW - DAY_MS).toISOString();
const ENV = {
  LEMONSQUEEZY_WEBHOOK_SECRET: SECRET,
  LEMONSQUEEZY_GROWTH_VARIANT_ID: "variant-growth",
  LEMONSQUEEZY_PRO_VARIANT_ID: "variant-pro",
};

function payload(overrides: {
  eventName?: string;
  meta?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    meta: {
      event_name: overrides.eventName ?? "subscription_created",
      custom_data: { uid: "user-123", plan: "growth", ...(overrides.meta?.custom_data as object ?? {}) },
      ...overrides.meta,
    },
    data: {
      type: "subscriptions",
      id: "sub-1",
      attributes: {
        status: "active",
        renews_at: FUTURE_ISO,
        ends_at: null,
        ...overrides.attributes,
      },
    },
  };
}

describe("Lemon Squeezy signature verification", () => {
  it("signs raw bodies with HMAC-SHA256 hex and verifies them", () => {
    const body = '{"meta":{"event_name":"order_created"}}';
    const signature = signLemonWebhook(body, SECRET);
    expect(signature).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyLemonSignature(body, signature, SECRET)).toBe(true);
    expect(verifyLemonSignature(body, signature.toUpperCase(), SECRET)).toBe(true);
    expect(verifyLemonSignature(body, `sha256=${signature}`, SECRET)).toBe(true);
  });

  it("rejects tampered bodies, wrong secrets and malformed signatures", () => {
    const body = '{"meta":{"event_name":"order_created"}}';
    const signature = signLemonWebhook(body, SECRET);
    expect(verifyLemonSignature(`${body} `, signature, SECRET)).toBe(false);
    expect(verifyLemonSignature(body, signature, "wrong-secret")).toBe(false);
    expect(verifyLemonSignature(body, null, SECRET)).toBe(false);
    expect(verifyLemonSignature(body, "", SECRET)).toBe(false);
    expect(verifyLemonSignature(body, "abc", SECRET)).toBe(false);
    expect(verifyLemonSignature(body, "z".repeat(64), SECRET)).toBe(false);
    expect(verifyLemonSignature(body, signature, "")).toBe(false);
    expect(verifyLemonSignature(body, signature, "   ")).toBe(false);
  });

  it("reads either accepted webhook secret env name", () => {
    expect(readLemonWebhookSecret({ LEMONSQUEEZY_WEBHOOK_SECRET: " a " })).toBe("a");
    expect(readLemonWebhookSecret({ LEMON_SQUEEZY_WEBHOOK_SECRET: " b " })).toBe("b");
    expect(
      readLemonWebhookSecret({
        LEMONSQUEEZY_WEBHOOK_SECRET: "a",
        LEMON_SQUEEZY_WEBHOOK_SECRET: "b",
      })
    ).toBe("a");
    expect(readLemonWebhookSecret({})).toBe("");
  });
});

describe("Lemon Squeezy event id and uid extraction", () => {
  it("resolves event ids from header, payload, then raw body hash", () => {
    expect(resolveLemonEventId("{}", { meta: { event_id: "body-id" } }, "header-id")).toBe(
      "header-id"
    );
    expect(resolveLemonEventId("{}", { meta: { event_id: "body-id" } })).toBe("body-id");
    expect(resolveLemonEventId("{}", { event_id: "root-id" })).toBe("root-id");
    const fallback = resolveLemonEventId('{"x":1}', {});
    expect(fallback).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(resolveLemonEventId('{"x":1}', {})).toBe(fallback);
  });

  it("extracts the account uid from custom_data variants", () => {
    expect(extractLemonUid(payload({}))).toBe("user-123");
    expect(
      extractLemonUid({ meta: { custom_data: JSON.stringify({ uid: "json-uid" }) } })
    ).toBe("json-uid");
    expect(
      extractLemonUid({ meta: { custom_data: { userId: "camel-uid" } } })
    ).toBe("camel-uid");
    expect(
      extractLemonUid({
        meta: { custom_data: { plan: "growth" } },
        data: { attributes: { custom_data: { user_id: "attr-uid" } } },
      })
    ).toBe("attr-uid");
    expect(extractLemonUid({ meta: { custom_data: { uid: 12345 } } })).toBe("12345");
    expect(extractLemonUid({ meta: { custom_data: {} } })).toBe("");
  });
});

describe("parseLemonWebhook", () => {
  it("grants Standard until renews_at on subscription_created", () => {
    const result = parseLemonWebhook(payload({}), NOW, ENV);
    expect(result).toEqual({
      kind: "entitlement",
      eventName: "subscription_created",
      uid: "user-123",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
    });
  });

  it("resolves the plan from variant IDs or product/variant names", () => {
    const proByVariant = parseLemonWebhook(
      payload({
        eventName: "subscription_updated",
        meta: { custom_data: { uid: "u-pro", plan: undefined } },
        attributes: {
          product_name: "Anything",
          first_subscription_item: { variant_id: "variant-pro" },
        },
      }),
      NOW,
      ENV
    );
    expect(proByVariant).toMatchObject({ kind: "entitlement", plan: "pro" });

    const growthByName = parseLemonWebhook(
      payload({
        meta: { custom_data: { uid: "u-name" } },
        attributes: { variant_name: "Vexora Growth Monthly" },
      }),
      NOW,
      ENV
    );
    expect(growthByName).toMatchObject({ kind: "entitlement", plan: "growth" });

    const proByName = parseLemonWebhook(
      payload({
        meta: { custom_data: { uid: "u-pro-name" } },
        attributes: { product_name: "Vexora Pro" },
      }),
      NOW,
      ENV
    );
    expect(proByName).toMatchObject({ kind: "entitlement", plan: "pro" });
  });

  it("uses ends_at for a cancelled subscription while the paid period is active", () => {
    const result = parseLemonWebhook(
      payload({
        eventName: "subscription_cancelled",
        attributes: { status: "cancelled", ends_at: FUTURE_ISO },
      }),
      NOW,
      ENV
    );
    expect(result).toEqual({
      kind: "entitlement",
      eventName: "subscription_cancelled",
      uid: "user-123",
      plan: "growth",
      planExpiresAt: Date.parse(FUTURE_ISO),
    });
  });

  it("downgrades cancelled subscriptions with no remaining paid time", () => {
    expect(
      parseLemonWebhook(
        payload({
          eventName: "subscription_cancelled",
          attributes: { status: "cancelled", ends_at: PAST_ISO },
        }),
        NOW,
        ENV
      )
    ).toMatchObject({ kind: "entitlement", plan: "free", planExpiresAt: null });

    expect(
      parseLemonWebhook(
        payload({
          eventName: "subscription_cancelled",
          attributes: { status: "cancelled", ends_at: null },
        }),
        NOW,
        ENV
      )
    ).toMatchObject({ kind: "entitlement", plan: "free", planExpiresAt: null });
  });

  it.each([
    ["subscription_expired", { status: "expired" }],
    ["subscription_paused", { status: "paused" }],
    ["order_refunded", { status: "refunded" }],
    ["subscription_updated", { status: "unpaid" }],
    ["subscription_updated", { status: "expired" }],
  ] as const)("downgrades on %s / %j", (eventName, attributes) => {
    const result = parseLemonWebhook(
      payload({ eventName, attributes }),
      NOW,
      ENV
    );
    expect(result).toMatchObject({
      kind: "entitlement",
      eventName,
      plan: "free",
      planExpiresAt: null,
    });
  });

  it("grants a 30-day window on one-time order_created", () => {
    const result = parseLemonWebhook(
      payload({
        eventName: "order_created",
        attributes: { status: "paid" },
      }),
      NOW,
      ENV
    );
    expect(result).toMatchObject({
      kind: "entitlement",
      plan: "growth",
      planExpiresAt: NOW + PLAN_ACCESS_DAYS * DAY_MS,
    });
  });

  it("defaults to a 30-day window when a subscription payload has no future dates", () => {
    const result = parseLemonWebhook(
      payload({
        attributes: { renews_at: null, ends_at: null, current_period_end: null },
      }),
      NOW,
      ENV
    );
    expect(result).toMatchObject({
      kind: "entitlement",
      plan: "growth",
      planExpiresAt: NOW + 30 * DAY_MS,
    });
  });

  it("ignores unsupported or nameless events", () => {
    expect(
      parseLemonWebhook(payload({ eventName: "affiliate_created" }), NOW, ENV)
    ).toEqual({ kind: "ignore", eventName: "affiliate_created", reason: "unsupported_event" });
    expect(
      parseLemonWebhook({ meta: {}, data: { attributes: {} } }, NOW, ENV)
    ).toEqual({ kind: "ignore", eventName: "", reason: "missing_event_name" });
  });

  it("returns structured 4xx errors for bad payloads", () => {
    expect(parseLemonWebhook(null, NOW, ENV)).toMatchObject({
      kind: "error",
      status: 400,
      code: "invalid_payload",
    });
    expect(parseLemonWebhook([], NOW, ENV)).toMatchObject({
      kind: "error",
      status: 400,
      code: "invalid_payload",
    });
    expect(
      parseLemonWebhook(
        {
          meta: { event_name: "subscription_created", custom_data: {} },
          data: { attributes: { status: "active" } },
        },
        NOW,
        ENV
      )
    ).toMatchObject({ kind: "error", status: 400, code: "missing_uid" });
    expect(
      parseLemonWebhook(
        payload({
          meta: { custom_data: { uid: "u-1", plan: undefined } },
          attributes: { status: "active" },
        }),
        NOW,
        {}
      )
    ).toMatchObject({ kind: "error", status: 422, code: "missing_plan" });
  });
});
