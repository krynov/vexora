import { describe, expect, it } from "vitest";
import { DAY_MS } from "./config";
import {
  buildPlanPreview,
  classifyPreviewTarget,
  computeDaysRemaining,
  nextUtcMidnightMs,
  normalisePreviewTarget,
  parsePlanPreviewResponse,
  parsePreviewQuery,
  utcDayKey,
  type BuildPlanPreviewInput,
  type PlanPreview,
} from "./preview";

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0); // 2026-12-26 12:00 UTC
const NEXT_MIDNIGHT = Date.UTC(2026, 11, 27, 0, 0, 0);

describe("classifyPreviewTarget", () => {
  it("normalises emails to lower case and trims surrounding space", () => {
    expect(classifyPreviewTarget("  Ada@Example.COM  ")).toEqual({
      ok: true,
      target: { kind: "email", value: "ada@example.com" },
    });
  });

  it("keeps the plus tag on an email address", () => {
    expect(classifyPreviewTarget("Ada+Plans@Example.com")).toEqual({
      ok: true,
      target: { kind: "email", value: "ada+plans@example.com" },
    });
  });

  it("accepts a uid and trims it", () => {
    expect(classifyPreviewTarget("  user_123-abc  ")).toEqual({
      ok: true,
      target: { kind: "uid", value: "user_123-abc" },
    });
    expect(classifyPreviewTarget("x".repeat(128))).toEqual({
      ok: true,
      target: { kind: "uid", value: "x".repeat(128) },
    });
  });

  it.each([undefined, null, 42, {}, [], "", "   "])(
    "rejects a missing or non-string identifier (%s)",
    (raw) => {
      expect(classifyPreviewTarget(raw)).toMatchObject({
        ok: false,
        code: "invalid_identifier",
      });
    }
  );

  it.each([
    "a@b",
    "two@@example.com",
    "a b@example.com",
    "ada@example",
    "@example.com",
    "ada@.com",
    `${"a".repeat(250)}@example.com`,
  ])("rejects malformed email %s", (email) => {
    expect(classifyPreviewTarget(email)).toMatchObject({
      ok: false,
      code: "invalid_email",
    });
  });

  it.each(["bad/uid", ".", "..", "x".repeat(129)])(
    "rejects malformed uid %s",
    (uid) => {
      expect(classifyPreviewTarget(uid)).toMatchObject({
        ok: false,
        code: "invalid_uid",
      });
    }
  );

  it("normalisePreviewTarget returns the target or null", () => {
    expect(normalisePreviewTarget(" Ada@Example.com ")).toEqual({
      kind: "email",
      value: "ada@example.com",
    });
    expect(normalisePreviewTarget("uid-1")).toEqual({ kind: "uid", value: "uid-1" });
    expect(normalisePreviewTarget("bad/uid")).toBeNull();
    expect(normalisePreviewTarget(null)).toBeNull();
  });
});

describe("parsePreviewQuery", () => {
  it("reads identifier, falling back to email and then uid", () => {
    expect(parsePreviewQuery(new URLSearchParams("identifier=User-1"))).toEqual({
      ok: true,
      target: { kind: "uid", value: "User-1" },
    });
    expect(
      parsePreviewQuery(new URLSearchParams("email=Ada%40Example.com&uid=user-1"))
    ).toEqual({
      ok: true,
      target: { kind: "email", value: "ada@example.com" },
    });
    expect(parsePreviewQuery(new URLSearchParams("uid=user-1"))).toEqual({
      ok: true,
      target: { kind: "uid", value: "user-1" },
    });
  });

  it("trusts the first non-empty parameter even when it is invalid", () => {
    expect(
      parsePreviewQuery(new URLSearchParams("identifier=bad%2Fuid&email=ada%40example.com"))
    ).toMatchObject({ ok: false, code: "invalid_uid" });
  });

  it("treats blank values as absent", () => {
    expect(
      parsePreviewQuery(new URLSearchParams("identifier=+&email=ada%40example.com"))
    ).toEqual({
      ok: true,
      target: { kind: "email", value: "ada@example.com" },
    });
    expect(parsePreviewQuery(new URLSearchParams(""))).toMatchObject({
      ok: false,
      code: "invalid_identifier",
    });
  });

  it("validates explicit email and uid parameters as their own kind", () => {
    expect(parsePreviewQuery(new URLSearchParams("email=not-an-email"))).toMatchObject({
      ok: false,
      code: "invalid_email",
    });
    expect(parsePreviewQuery(new URLSearchParams("email=Ada%40Example.com"))).toEqual({
      ok: true,
      target: { kind: "email", value: "ada@example.com" },
    });
    expect(parsePreviewQuery(new URLSearchParams("uid=bad%2Fuid"))).toMatchObject({
      ok: false,
      code: "invalid_uid",
    });
    expect(parsePreviewQuery(new URLSearchParams("uid=user-1"))).toEqual({
      ok: true,
      target: { kind: "uid", value: "user-1" },
    });
    // An explicit uid stays a uid even when it contains @.
    expect(parsePreviewQuery(new URLSearchParams("uid=user%40example.com"))).toEqual({
      ok: true,
      target: { kind: "uid", value: "user@example.com" },
    });
  });
});

describe("preview clock helpers", () => {
  it("derives the UTC day key and next midnight", () => {
    expect(utcDayKey(NOW)).toBe("2026-12-26");
    expect(utcDayKey(Date.UTC(2026, 11, 26, 23, 59, 59, 999))).toBe("2026-12-26");
    expect(utcDayKey(Date.UTC(2026, 11, 27, 0, 0, 0))).toBe("2026-12-27");
    expect(nextUtcMidnightMs(NOW)).toBe(NEXT_MIDNIGHT);
    // Month and year rollovers.
    expect(nextUtcMidnightMs(Date.UTC(2026, 11, 31, 23, 59, 59))).toBe(
      Date.UTC(2027, 0, 1, 0, 0, 0)
    );
    // Exactly at midnight means the following day's midnight.
    expect(nextUtcMidnightMs(NEXT_MIDNIGHT)).toBe(Date.UTC(2026, 11, 28, 0, 0, 0));
  });

  it("computes whole days remaining rounded up, zero once expired", () => {
    expect(computeDaysRemaining(null, NOW)).toBeNull();
    expect(computeDaysRemaining(Number.NaN, NOW)).toBeNull();
    expect(computeDaysRemaining(Number.POSITIVE_INFINITY, NOW)).toBeNull();
    expect(computeDaysRemaining(NOW - 1, NOW)).toBe(0);
    expect(computeDaysRemaining(NOW, NOW)).toBe(0);
    expect(computeDaysRemaining(NOW + 1, NOW)).toBe(1);
    expect(computeDaysRemaining(NOW + DAY_MS, NOW)).toBe(1);
    expect(computeDaysRemaining(NOW + DAY_MS + 1, NOW)).toBe(2);
    expect(computeDaysRemaining(NOW + 3 * DAY_MS + 5 * 3_600_000, NOW)).toBe(4);
  });
});

function previewInput(
  overrides: Partial<BuildPlanPreviewInput> = {}
): BuildPlanPreviewInput {
  const expiresAt = Date.UTC(2026, 11, 30, 17, 0, 0);
  return {
    target: { kind: "email", value: "ada@example.com" },
    uid: "uid-1",
    userExists: true,
    snapshot: {
      plan: "growth",
      storedPlan: "growth",
      planExpiresAt: expiresAt,
      billingProvider: "manual",
      expired: false,
    },
    usage: { used: 2, backend: "redis" },
    now: NOW,
    ...overrides,
  };
}

describe("buildPlanPreview", () => {
  it("assembles an active paid preview with today's quota", () => {
    const expiresAt = Date.UTC(2026, 11, 30, 17, 0, 0);
    const preview = buildPlanPreview(previewInput());

    expect(preview).toEqual({
      identifier: "ada@example.com",
      identifierKind: "email",
      uid: "uid-1",
      userExists: true,
      plan: "growth",
      storedPlan: "growth",
      planExpiresAt: expiresAt,
      daysRemaining: 5,
      expired: false,
      billingProvider: "manual",
      quota: {
        dayKey: "2026-12-26",
        used: 2,
        limit: 5,
        remaining: 3,
        resetAt: NEXT_MIDNIGHT,
        backend: "redis",
      },
      checkedAt: NOW,
    });
  });

  it("keeps the stored expiry of an expired paid plan and limits to Free", () => {
    const expiresAt = NOW - 2 * DAY_MS;
    const preview = buildPlanPreview(
      previewInput({
        target: { kind: "uid", value: "uid-2" },
        uid: "uid-2",
        snapshot: {
          plan: "free",
          storedPlan: "pro",
          planExpiresAt: expiresAt,
          billingProvider: "lemonsqueezy",
          expired: true,
        },
        usage: { used: 3, backend: "memory" },
      })
    );

    expect(preview).toMatchObject({
      identifier: "uid-2",
      identifierKind: "uid",
      plan: "free",
      storedPlan: "pro",
      planExpiresAt: expiresAt,
      daysRemaining: 0,
      expired: true,
      billingProvider: "lemonsqueezy",
      quota: {
        dayKey: "2026-12-26",
        used: 3,
        limit: 2,
        remaining: 0,
        resetAt: NEXT_MIDNIGHT,
        backend: "memory",
      },
    });
  });

  it("treats a truly Free account as having no expiry and clamps usage", () => {
    const preview = buildPlanPreview(
      previewInput({
        snapshot: {
          plan: "free",
          storedPlan: "free",
          planExpiresAt: NOW + DAY_MS,
          billingProvider: "   ",
          expired: false,
        },
        usage: { used: -3, backend: "memory" },
      })
    );

    expect(preview).toMatchObject({
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      daysRemaining: null,
      billingProvider: "none",
      quota: { used: 0, limit: 2, remaining: 2 },
    });
  });

  it("handles a paid plan with no expiry (lifetime grant)", () => {
    const preview = buildPlanPreview(
      previewInput({
        userExists: false,
        snapshot: {
          plan: "pro",
          storedPlan: "pro",
          planExpiresAt: null,
          billingProvider: "manual",
          expired: false,
        },
        usage: { used: 0, backend: "memory" },
      })
    );

    expect(preview).toMatchObject({
      userExists: false,
      plan: "pro",
      storedPlan: "pro",
      planExpiresAt: null,
      daysRemaining: null,
      quota: { limit: 8, used: 0, remaining: 8 },
    });
  });

  it("rounds fractional usage and handles non-finite usage", () => {
    const fractional = buildPlanPreview(
      previewInput({ usage: { used: 2.9, backend: "redis" } })
    );
    expect(fractional.quota.used).toBe(2);

    const invalid = buildPlanPreview(
      previewInput({ usage: { used: Number.NaN, backend: "redis" } })
    );
    expect(invalid.quota).toMatchObject({ used: 0, remaining: 5 });
  });
});

describe("parsePlanPreviewResponse", () => {
  function validPreview(): PlanPreview {
    return buildPlanPreview(previewInput());
  }

  it("parses the API envelope and a flat preview object", () => {
    const preview = validPreview();
    expect(parsePlanPreviewResponse({ ok: true, preview })).toEqual(preview);
    expect(parsePlanPreviewResponse(preview)).toEqual(preview);
  });

  it("survives a JSON round-trip of the API response", () => {
    const preview = validPreview();
    const response = JSON.parse(JSON.stringify({ ok: true, preview })) as unknown;
    expect(parsePlanPreviewResponse(response)).toEqual(preview);
  });

  it("fills safe defaults for optional fields", () => {
    const preview = validPreview();
    const stripped: Record<string, unknown> = { ...preview };
    delete stripped.billingProvider;
    delete stripped.userExists;
    delete stripped.expired;
    delete stripped.planExpiresAt;
    delete stripped.daysRemaining;

    expect(parsePlanPreviewResponse(stripped)).toEqual({
      ...preview,
      billingProvider: "none",
      userExists: false,
      expired: false,
      planExpiresAt: null,
      daysRemaining: null,
    });
  });

  it.each([undefined, null, "preview", 5, [], {}, { ok: true }])(
    "returns null for a malformed response (%s)",
    (value) => {
      expect(parsePlanPreviewResponse(value)).toBeNull();
    }
  );

  it.each<[string, (preview: Record<string, unknown>) => void]>([
    ["unknown identifierKind", (preview) => { preview.identifierKind = "phone"; }],
    ["missing identifier", (preview) => { preview.identifier = ""; }],
    ["missing uid", (preview) => { preview.uid = "   "; }],
    ["unknown plan", (preview) => { preview.plan = "enterprise"; }],
    ["unknown stored plan", (preview) => { preview.storedPlan = "enterprise"; }],
    ["non-numeric checkedAt", (preview) => { preview.checkedAt = "yesterday"; }],
    ["missing quota", (preview) => { preview.quota = null; }],
  ])("returns null for %s", (_name, mutate) => {
    const preview = validPreview() as unknown as Record<string, unknown>;
    mutate(preview);
    expect(parsePlanPreviewResponse(preview)).toBeNull();
  });

  it.each<[string, Record<string, unknown>]>([
    ["limit as a string", { limit: "5" }],
    ["negative usage as a string", { used: "2" }],
    ["missing remaining", { remaining: undefined }],
    ["missing resetAt", { resetAt: null }],
    ["unknown backend", { backend: "firestore" }],
    ["blank dayKey", { dayKey: "  " }],
  ])("returns null when quota has %s", (_name, quotaPatch) => {
    const preview = validPreview();
    const broken = {
      ...preview,
      quota: { ...preview.quota, ...quotaPatch },
    };
    expect(parsePlanPreviewResponse(broken)).toBeNull();
  });

  it("does not accept the envelope when preview itself is malformed", () => {
    expect(
      parsePlanPreviewResponse({ ok: true, preview: { ...validPreview(), uid: "" } })
    ).toBeNull();
  });
});
