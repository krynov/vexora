import { describe, expect, it } from "vitest";
import type { PlanId } from "./config";
import {
  PLAN_PRESETS,
  applyPlanPreset,
  buildAdminPlanPayload,
  getPlanPreset,
  isPlanDowngrade,
  requiresDowngradeConfirmation,
  type PlanPresetId,
} from "./admin-presets";

describe("PLAN_PRESETS", () => {
  it("offers 30d Standard, 30d Pro and a destructive Downgrade to Free preset", () => {
    expect(
      PLAN_PRESETS.map((preset) => ({
        id: preset.id,
        label: preset.label,
        plan: preset.plan,
        days: preset.days,
        destructive: preset.destructive,
      }))
    ).toEqual([
      { id: "growth-30d", label: "30d Standard", plan: "growth", days: 30, destructive: false },
      { id: "pro-30d", label: "30d Pro", plan: "pro", days: 30, destructive: false },
      { id: "free", label: "Downgrade to Free", plan: "free", days: null, destructive: true },
    ]);
    for (const preset of PLAN_PRESETS) {
      expect(preset.description.length).toBeGreaterThan(0);
    }
  });

  it("getPlanPreset finds each preset and falls back to the first entry", () => {
    expect(getPlanPreset("pro-30d").plan).toBe("pro");
    expect(getPlanPreset("free").destructive).toBe(true);
    expect(getPlanPreset("unknown" as PlanPresetId)).toBe(PLAN_PRESETS[0]);
  });
});

describe("applyPlanPreset", () => {
  it("returns the plan and the string days value for paid presets", () => {
    expect(applyPlanPreset("growth-30d")).toEqual({ plan: "growth", days: "30" });
    expect(applyPlanPreset("pro-30d")).toEqual({ plan: "pro", days: "30" });
  });

  it("leaves the days field alone for Free", () => {
    expect(applyPlanPreset("free")).toEqual({ plan: "free", days: null });
  });
});

describe("isPlanDowngrade", () => {
  it("always treats Free as a downgrade/revoke, even with no known current plan", () => {
    for (const current of [null, undefined, "free", "growth", "pro"] as const) {
      expect(isPlanDowngrade(current, "free")).toBe(true);
      expect(requiresDowngradeConfirmation("free", current)).toBe(true);
    }
  });

  it("treats Pro -> Standard as a downgrade", () => {
    expect(isPlanDowngrade("pro", "growth")).toBe(true);
    expect(requiresDowngradeConfirmation("growth", "pro")).toBe(true);
  });

  it("does not treat upgrades, renewals or unknown-current changes as downgrades", () => {
    const cases: Array<[PlanId | null | undefined, PlanId]> = [
      [null, "growth"],
      [undefined, "pro"],
      ["free", "growth"],
      ["free", "pro"],
      ["growth", "growth"],
      ["growth", "pro"],
      ["pro", "pro"],
    ];
    for (const [current, next] of cases) {
      expect(isPlanDowngrade(current, next)).toBe(false);
      expect(requiresDowngradeConfirmation(next, current)).toBe(false);
    }
  });
});

describe("buildAdminPlanPayload", () => {
  it("builds a uid payload with trimmed note, extendDays and normalised ticket ref", () => {
    const result = buildAdminPlanPayload({
      identifier: "  user-1  ",
      plan: "growth",
      days: " 30 ",
      ticketRef: " vx-fa6d97 ",
      note: "  Bank transfer confirmed  ",
    });

    expect(result).toEqual({
      ok: true,
      payload: {
        uid: "user-1",
        plan: "growth",
        note: "Bank transfer confirmed",
        extendDays: 30,
        ticketRef: "VX-FA6D97",
      },
    });
  });

  it("builds an email payload without a uid", () => {
    const result = buildAdminPlanPayload({
      identifier: " Ada@Example.com ",
      plan: "pro",
      days: "14",
      ticketRef: "",
      note: "",
    });

    expect(result).toEqual({
      ok: true,
      payload: {
        email: "ada@example.com",
        plan: "pro",
        note: "",
        extendDays: 14,
      },
    });
  });

  it("never sends extendDays for Free and ignores an invalid days field", () => {
    const result = buildAdminPlanPayload({
      identifier: "user-1",
      plan: "free",
      days: "not-a-number",
      ticketRef: "VX-ABC123",
      note: "  Support revoke ",
    });

    expect(result).toEqual({
      ok: true,
      payload: {
        uid: "user-1",
        plan: "free",
        note: "Support revoke",
        ticketRef: "VX-ABC123",
      },
    });
  });

  it("accepts the boundary values for days", () => {
    for (const days of ["1", "3650"]) {
      const result = buildAdminPlanPayload({
        identifier: "user-1",
        plan: "growth",
        days,
        ticketRef: "",
        note: "",
      });
      expect(result).toEqual({
        ok: true,
        payload: {
          uid: "user-1",
          plan: "growth",
          note: "",
          extendDays: Number(days),
        },
      });
    }
  });

  it.each(["", "   ", "0", "3651", "1.5", "-3", "abc", "1e2", "+5"])(
    "rejects invalid days value %j",
    (days) => {
      const result = buildAdminPlanPayload({
        identifier: "user-1",
        plan: "growth",
        days,
        ticketRef: "",
        note: "",
      });
      expect(result).toEqual({
        ok: false,
        error: "Days must be a whole number between 1 and 3650.",
      });
    }
  );

  it("rejects invalid ticket references and ignores blank ones", () => {
    const invalid = buildAdminPlanPayload({
      identifier: "user-1",
      plan: "growth",
      days: "30",
      ticketRef: "VX-123",
      note: "",
    });
    expect(invalid).toEqual({
      ok: false,
      error: "Ticket reference must look like VX-FA6D97.",
    });

    const blank = buildAdminPlanPayload({
      identifier: "user-1",
      plan: "growth",
      days: "30",
      ticketRef: "   ",
      note: "",
    });
    expect(blank.ok && "ticketRef" in blank.payload).toBe(false);
  });

  it("rejects an invalid identifier", () => {
    for (const identifier of ["", "   ", "bad/uid", "not-an-email@"]) {
      const result = buildAdminPlanPayload({
        identifier,
        plan: "growth",
        days: "30",
        ticketRef: "",
        note: "",
      });
      expect(result.ok).toBe(false);
    }
  });
});
