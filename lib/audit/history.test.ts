import { describe, expect, it } from "vitest";
import { countIssues, summariseAudit } from "./history";
import type { AuditResult } from "./types";

const result: AuditResult = {
  requestedUrl: "https://example.com",
  finalUrl: "https://example.com/",
  hostname: "example.com",
  fetchedAt: "2026-01-01T00:00:00.000Z",
  responseTimeMs: 123,
  overallScore: 8.4,
  categories: [
    {
      id: "security",
      title: "Security",
      description: "",
      score: 9,
      passed: 2,
      total: 3,
      items: [
        { label: "HSTS", status: "pass", detail: "" },
        { label: "CSP", status: "warn", detail: "" },
        { label: "X-Frame-Options", status: "fail", detail: "" },
      ],
    },
    {
      id: "seo",
      title: "SEO",
      description: "",
      score: 7.5,
      passed: 1,
      total: 2,
      items: [
        { label: "Title", status: "pass", detail: "" },
        { label: "Canonical", status: "fail", detail: "" },
      ],
    },
  ],
  fixes: [
    {
      categoryId: "security",
      categoryLabel: "Security",
      title: "Add X-Frame-Options",
      evidence: "",
      recommendation: "",
    },
  ],
};

describe("audit history summary", () => {
  it("counts fail and warn checks across categories", () => {
    expect(countIssues(result)).toEqual({ fail: 2, warn: 1 });
  });

  it("builds a list-friendly summary", () => {
    const summary = summariseAudit("audit-1", result, "api", 1700000000000);
    expect(summary.id).toBe("audit-1");
    expect(summary.hostname).toBe("example.com");
    expect(summary.url).toBe("https://example.com/");
    expect(summary.overallScore).toBeCloseTo(8.4);
    expect(summary.source).toBe("api");
    expect(summary.createdAt).toBe(1700000000000);
    expect(summary.fixCount).toBe(1);
    expect(summary.failCount).toBe(2);
    expect(summary.warnCount).toBe(1);
    expect(summary.categories).toEqual([
      { id: "security", title: "Security", score: 9 },
      { id: "seo", title: "SEO", score: 7.5 },
    ]);
  });
});
