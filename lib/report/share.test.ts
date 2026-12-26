import { describe, expect, it } from "vitest";
import { badgeColor, normaliseBadgeScore } from "./badge";
import {
  decodeShare,
  encodeShare,
  htmlBadge,
  markdownBadge,
  readShareHash,
  shareUrl,
  toSharePayload,
} from "./share";
import type { AuditResult } from "@/lib/audit/types";

const result: AuditResult = {
  requestedUrl: "example.com",
  finalUrl: "https://example.com/",
  hostname: "example.com",
  fetchedAt: "2026-01-01T00:00:00.000Z",
  responseTimeMs: 120,
  overallScore: 9.8,
  categories: [
    {
      id: "seo",
      title: "SEO",
      description: "",
      score: 9.5,
      passed: 1,
      total: 1,
      items: [],
    },
  ],
  fixes: [
    {
      categoryId: "seo",
      categoryLabel: "SEO",
      title: "Add a meta description",
      evidence: "Missing",
      recommendation: "Add a 50–160 character description.",
    },
  ],
};

describe("share payloads", () => {
  it("round-trips the public snapshot", () => {
    const encoded = encodeShare(toSharePayload(result));
    expect(encoded).not.toMatch(/[+/=]/);
    expect(decodeShare(encoded)).toEqual({
      v: 1,
      u: "https://example.com/",
      h: "example.com",
      s: 9.8,
      d: "2026-01-01T00:00:00.000Z",
      c: [{ i: "seo", t: "SEO", s: 9.5 }],
      f: [{ t: "Add a meta description", r: "Add a 50–160 character description." }],
    });
  });

  it("rejects malformed, oversized and wrong-version payloads", () => {
    expect(decodeShare("")).toBeNull();
    expect(decodeShare("not-base64")).toBeNull();
    expect(decodeShare(encodeShare({ ...toSharePayload(result), v: 2 as unknown as 1 }))).toBeNull();
    expect(decodeShare("A".repeat(12_001))).toBeNull();
  });

  it("clamps scores and strips unexpected fields", () => {
    const encoded = encodeShare({
      ...toSharePayload(result),
      s: 42,
      c: [{ i: "x", t: "X", s: -3 }],
    });
    const decoded = decodeShare(encoded);
    expect(decoded?.s).toBe(10);
    expect(decoded?.c[0]?.s).toBe(0);
  });

  it("builds share URLs and badges with an optional signed token", () => {
    const link = shareUrl("https://vexora.test", result);
    expect(link.startsWith("https://vexora.test/share#r=")).toBe(true);
    expect(markdownBadge("https://vexora.test", result, link)).toContain(
      "https://vexora.test/api/badge?token="
    );
    const signed = markdownBadge("https://vexora.test", result, link, "abc.def.ghi");
    expect(signed).toContain("https://vexora.test/api/badge?token=abc.def.ghi)");
    expect(signed).toContain(`](${link})`);
    const html = htmlBadge("https://vexora.test", result, link, "abc.def.ghi");
    expect(html).toContain('src="https://vexora.test/api/badge?token=abc.def.ghi"');
    expect(html).toContain(`href="${link}"`);
  });

  it("reads the shared scorecard payload back from a URL hash", () => {
    const link = shareUrl("https://vexora.test", result);
    const hash = new URL(link).hash;
    expect(readShareHash(hash)).toMatchObject({
      h: "example.com",
      u: "https://example.com/",
      s: 9.8,
      c: [{ i: "seo", t: "SEO", s: 9.5 }],
      f: [{ t: "Add a meta description" }],
    });
    expect(readShareHash(link)).toMatchObject({ h: "example.com" });
    expect(readShareHash("#tab=summary&r=" + encodeShare(toSharePayload(result)))).toMatchObject({
      h: "example.com",
    });
    expect(readShareHash("")).toBeNull();
    expect(readShareHash("#r=%E0%A4%A")).toBeNull();
    expect(readShareHash("#r=not-valid")).toBeNull();
  });
});

describe("badge scores", () => {
  it("clamps and rounds", () => {
    expect(normaliseBadgeScore("9.84")).toBe(9.8);
    expect(normaliseBadgeScore("-2")).toBe(0);
    expect(normaliseBadgeScore("99")).toBe(10);
    expect(normaliseBadgeScore("abc")).toBe(0);
    expect(normaliseBadgeScore(null)).toBe(0);
  });

  it("picks a colour band", () => {
    expect(badgeColor(9)).toBe("#34D399");
    expect(badgeColor(6)).toBe("#F0B429");
    expect(badgeColor(2)).toBe("#FB7185");
  });
});
