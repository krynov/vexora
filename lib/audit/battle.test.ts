import { describe, expect, it } from "vitest";
import type { AuditResult } from "./types";
import { buildBattle } from "./battle";

function result(
  overallScore: number,
  categories: { id: string; title: string; score: number }[]
): AuditResult {
  return {
    requestedUrl: "https://example.com",
    finalUrl: "https://example.com/",
    hostname: "example.com",
    fetchedAt: "2026-01-01T00:00:00.000Z",
    responseTimeMs: 120,
    overallScore,
    fixes: [],
    categories: categories.map((category) => ({
      ...category,
      description: "",
      passed: 0,
      total: 0,
      items: [],
    })),
  };
}

describe("buildBattle", () => {
  it("declares your site the winner and ranks strengths", () => {
    const summary = buildBattle(
      result(9.2, [
        { id: "seo", title: "SEO", score: 10 },
        { id: "performance", title: "Performance", score: 8 },
      ]),
      result(7.4, [
        { id: "seo", title: "SEO", score: 6 },
        { id: "performance", title: "Performance", score: 8 },
      ])
    );

    expect(summary.winner).toBe("yours");
    expect(summary.lead).toBe(1.8);
    expect(summary.strengths.map((category) => category.id)).toEqual(["seo"]);
    expect(summary.gaps).toEqual([]);
    expect(summary.categories.find((category) => category.id === "performance")?.winner).toBe(
      "tie"
    );
  });

  it("reports a competitor lead and the biggest gaps", () => {
    const summary = buildBattle(
      result(6.1, [
        { id: "seo", title: "SEO", score: 5 },
        { id: "performance", title: "Performance", score: 7 },
      ]),
      result(9.0, [
        { id: "seo", title: "SEO", score: 9 },
        { id: "performance", title: "Performance", score: 8 },
      ])
    );

    expect(summary.winner).toBe("competitor");
    expect(summary.lead).toBe(2.9);
    expect(summary.gaps.map((category) => category.id)).toEqual(["seo", "performance"]);
  });

  it("ignores categories that could not run on either side", () => {
    const summary = buildBattle(
      result(9.5, [
        { id: "seo", title: "SEO", score: 10 },
        { id: "monetization", title: "Ads", score: -1 },
      ]),
      result(9.5, [
        { id: "seo", title: "SEO", score: 10 },
        { id: "monetization", title: "Ads", score: -1 },
      ])
    );

    expect(summary.categories.map((category) => category.id)).toEqual(["seo"]);
    expect(summary.winner).toBe("tie");
    expect(summary.lead).toBe(0);
  });
});
