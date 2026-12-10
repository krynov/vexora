import { describe, expect, it } from "vitest";
import type { AuditResult } from "@/lib/audit/types";
import {
  categorySummary,
  reportFileName,
  reportToJson,
  reportToMarkdown,
} from "./format";

const result = {
  requestedUrl: "https://example.com/",
  finalUrl: "https://example.com/",
  hostname: "example.com",
  fetchedAt: "2026-12-10T09:08:50.981Z",
  responseTimeMs: 162,
  overallScore: 8.6,
  categories: [
    {
      id: "seo",
      title: "SEO",
      description: "Crawlability and search signals.",
      score: 9.5,
      passed: 3,
      total: 4,
      items: [{ label: "Title tag", status: "pass", detail: "48 characters." }],
    },
  ],
  fixes: [
    {
      categoryId: "security-headers",
      categoryLabel: "Security headers",
      title: "Add a Content-Security-Policy",
      evidence: "No CSP header.",
      recommendation: "Send a CSP header.",
      diff: 'Content-Security-Policy: default-src "self"',
    },
  ],
} as unknown as AuditResult;

describe("reportFileName", () => {
  it("uses the hostname, scan date and extension", () => {
    expect(reportFileName(result, "pdf")).toBe("vexora-audit-example.com-2026-12-10.pdf");
  });

  it("sanitises hostnames that contain unsafe characters", () => {
    const odd = { ...result, hostname: "exa mple.com" } as AuditResult;
    expect(reportFileName(odd, "json")).toBe("vexora-audit-exa-mple.com-2026-12-10.json");
  });
});

describe("categorySummary", () => {
  it("formats a scored category", () => {
    expect(categorySummary(result.categories[0])).toBe("9.5/10 · 3/4 passed");
  });

  it("labels a category that could not run", () => {
    expect(categorySummary({ ...result.categories[0], score: -1 })).toBe("Not applicable");
  });
});

describe("reportToJson", () => {
  it("wraps the report with generator metadata", () => {
    const parsed = JSON.parse(reportToJson(result)) as {
      generator: string;
      report: AuditResult;
    };
    expect(parsed.generator).toBe("Vexora");
    expect(parsed.report.hostname).toBe("example.com");
  });
});

describe("reportToMarkdown", () => {
  it("includes scores, categories and priority fixes", () => {
    const markdown = reportToMarkdown(result);
    expect(markdown).toContain("# Vexora audit — example.com");
    expect(markdown).toContain("**Overall score:** 8.6 / 10");
    expect(markdown).toContain("| SEO | 9.5 | 3/4 passed |");
    expect(markdown).toContain("### Add a Content-Security-Policy (Security headers)");
  });
});
