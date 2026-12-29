import { describe, expect, it } from "vitest";
import {
  HONESTY_CEILING,
  applyHonestyGuard,
  configuredSelfDomains,
  isSelfDomain,
} from "./honesty";
import type { AuditResult } from "./types";

function result(overrides: Partial<AuditResult> = {}): AuditResult {
  return {
    requestedUrl: "https://vexora-audit.vercel.app/",
    finalUrl: "https://vexora-audit.vercel.app/",
    hostname: "vexora-audit.vercel.app",
    fetchedAt: "2026-01-01T00:00:00.000Z",
    responseTimeMs: 100,
    overallScore: 10,
    categories: [],
    fixes: [],
    ...overrides,
  };
}

describe("honesty ceiling / realism guard", () => {
  it("caps Vexora self-domain scores at 9.1 and never shows a perfect 10", () => {
    const guarded = applyHonestyGuard(result(), "");
    expect(HONESTY_CEILING).toBe(9.1);
    expect(guarded.overallScore).toBe(9.1);
    expect(guarded.overallScore).toBeLessThan(10);
    expect(guarded.honesty).toMatchObject({
      selfDomain: true,
      ceiling: 9.1,
      ceilingApplied: true,
      scannedScore: 10,
      finalScore: 9.1,
    });
  });

  it("emits non-dismissible operational and architectural trade-offs", () => {
    const guarded = applyHonestyGuard(result(), "");
    const tradeoffs = guarded.honesty?.tradeoffs ?? [];
    expect(tradeoffs.length).toBeGreaterThanOrEqual(4);
    expect(new Set(tradeoffs.map((t) => t.id)).size).toBe(tradeoffs.length);
    expect(tradeoffs.every((t) => t.dismissible === false)).toBe(true);
    expect(tradeoffs.some((t) => t.scope === "operational")).toBe(true);
    expect(tradeoffs.some((t) => t.scope === "architectural")).toBe(true);
    expect(tradeoffs.every((t) => t.detail.length > 40 && t.title.length > 10)).toBe(true);
  });

  it("recognises subdomains and configured VEXORA_SELF_DOMAINS entries", () => {
    expect(isSelfDomain("vexora-audit.vercel.app")).toBe(true);
    expect(isSelfDomain("preview.vexora-audit.vercel.app")).toBe(true);
    expect(isSelfDomain("audit.vexora.test", "vexora.test")).toBe(true);
    expect(isSelfDomain("vexora.test", "https://vexora.test/, example.org")).toBe(true);
    expect(isSelfDomain("notvexora-audit.vercel.app")).toBe(false);
    expect(isSelfDomain("example.com", "vexora.test")).toBe(false);
    expect(configuredSelfDomains("Vexora.Test, audit.example.net")).toEqual([
      "vexora-audit.vercel.app",
      "vexora.test",
      "audit.example.net",
    ]);

    const guarded = applyHonestyGuard(
      result({
        requestedUrl: "https://audit.vexora.test/",
        finalUrl: "https://audit.vexora.test/",
        hostname: "audit.vexora.test",
        overallScore: 9.8,
      }),
      "vexora.test"
    );
    expect(guarded.overallScore).toBe(9.1);
    expect(guarded.honesty?.ceilingApplied).toBe(true);
  });

  it("clamps at the ceiling even when the raw score is only slightly above it", () => {
    const guarded = applyHonestyGuard(result({ overallScore: 9.7 }), "");
    expect(guarded.overallScore).toBe(9.1);
    expect(guarded.honesty?.ceilingApplied).toBe(true);
    expect(guarded.honesty?.scannedScore).toBe(9.7);
  });

  it("keeps the trade-offs but does not mark the ceiling applied below 9.1", () => {
    const guarded = applyHonestyGuard(result({ overallScore: 8.4 }), "");
    expect(guarded.overallScore).toBe(8.4);
    expect(guarded.honesty).toMatchObject({
      selfDomain: true,
      ceiling: 9.1,
      ceilingApplied: false,
      scannedScore: 8.4,
      finalScore: 8.4,
    });
    expect(guarded.honesty?.tradeoffs).toHaveLength(4);
  });

  it("leaves third-party domains untouched", () => {
    const external = result({
      requestedUrl: "https://example.com/",
      finalUrl: "https://example.com/",
      hostname: "example.com",
      overallScore: 9.9,
    });
    const guarded = applyHonestyGuard(external, "");
    expect(guarded.overallScore).toBe(9.9);
    expect(guarded.honesty).toMatchObject({
      selfDomain: false,
      ceilingApplied: false,
      tradeoffs: [],
    });
  });
});
