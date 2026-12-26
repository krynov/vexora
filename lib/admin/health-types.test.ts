import { describe, expect, it } from "vitest";
import { parseOpsHealthResponse, type OpsHealth } from "./health-types";

const HEALTH: OpsHealth = {
  checkedAt: Date.UTC(2026, 11, 26, 12, 0, 0),
  redis: { status: "ok", latencyMs: 23 },
  webhook: {
    status: "ok",
    signingConfigured: true,
    lastEventAt: Date.UTC(2026, 11, 26, 11, 30, 0),
    lastEventStatus: "processed",
  },
  firestore: { status: "ok" },
};

describe("parseOpsHealthResponse", () => {
  it("parses the { ok, health } API envelope", () => {
    expect(parseOpsHealthResponse({ ok: true, health: HEALTH })).toEqual(HEALTH);
  });

  it("parses a flat health object as well", () => {
    expect(parseOpsHealthResponse(HEALTH)).toEqual(HEALTH);
  });

  it("survives a JSON round-trip", () => {
    const response = JSON.parse(JSON.stringify({ ok: true, health: HEALTH })) as unknown;
    expect(parseOpsHealthResponse(response)).toEqual(HEALTH);
  });

  it("accepts every status label and nullable event fields", () => {
    for (const status of ["ok", "degraded", "unconfigured"] as const) {
      const health: OpsHealth = {
        checkedAt: 1,
        redis: { status, latencyMs: null },
        webhook: {
          status,
          signingConfigured: false,
          lastEventAt: null,
          lastEventStatus: null,
        },
        firestore: { status },
      };
      expect(parseOpsHealthResponse({ ok: true, health })).toEqual(health);
    }
  });

  it("normalises the last event status label and defensive coercions", () => {
    const parsed = parseOpsHealthResponse({
      checkedAt: 123,
      redis: { status: "ok", latencyMs: "fast" },
      webhook: {
        status: "ok",
        signingConfigured: "yes",
        lastEventAt: "yesterday",
        lastEventStatus: `  ${"a".repeat(60)}  `,
      },
      firestore: { status: "unconfigured" },
    });

    expect(parsed).toEqual({
      checkedAt: 123,
      redis: { status: "ok", latencyMs: null },
      webhook: {
        status: "ok",
        signingConfigured: false,
        lastEventAt: null,
        lastEventStatus: "a".repeat(40),
      },
      firestore: { status: "unconfigured" },
    });
  });

  it("blank or non-string event status labels become null", () => {
    for (const lastEventStatus of ["   ", 5, null, undefined]) {
      const parsed = parseOpsHealthResponse({
        ...HEALTH,
        webhook: { ...HEALTH.webhook, lastEventStatus },
      });
      expect(parsed?.webhook.lastEventStatus).toBeNull();
    }
  });

  it.each([undefined, null, "health", 5, [], {}])(
    "returns null for a non-object or empty payload (%s)",
    (value) => {
      expect(parseOpsHealthResponse(value)).toBeNull();
    }
  );

  it.each<[string, Record<string, unknown>]>([
    ["missing checkedAt", { checkedAt: undefined }],
    ["non-numeric checkedAt", { checkedAt: "now" }],
    ["missing redis", { redis: undefined }],
    ["redis is an array", { redis: [] }],
    ["missing webhook", { webhook: null }],
    ["missing firestore", { firestore: "ok" }],
    ["bad redis status", { redis: { status: "down", latencyMs: 1 } }],
    ["bad webhook status", { webhook: { status: "maybe" } }],
    ["bad firestore status", { firestore: { status: "error" } }],
  ])("returns null for %s", (_name, patch) => {
    const payload: Record<string, unknown> = { ...HEALTH };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete payload[key];
      else payload[key] = value;
    }
    expect(parseOpsHealthResponse(payload)).toBeNull();
    expect(parseOpsHealthResponse({ ok: true, health: payload })).toBeNull();
  });
});
