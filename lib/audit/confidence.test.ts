import { describe, expect, it } from "vitest";
import {
  PARTIAL_THRESHOLD,
  VERIFIED_THRESHOLD,
  assessCheckConfidence,
  buildConfidenceLedger,
  confidenceLevel,
  deriveBlindSpots,
} from "./confidence";
import { scoreCategory } from "./checks";
import type { CatalogCategory, Signals } from "./checks/shared";
import type { CheckItem, ProbeState } from "./types";

function signals(overrides: Partial<Signals> = {}): Signals {
  return {
    links: [],
    ...overrides,
  } as Signals;
}

function probe(overrides: Partial<ProbeState>): ProbeState {
  return {
    id: "robots",
    surface: "robots.txt",
    target: "https://example.com/robots.txt",
    ok: false,
    status: 403,
    ...overrides,
  };
}

describe("blind-spot & confidence ledger", () => {
  it("maps confidence numbers onto verified / partial / unverified levels", () => {
    expect(confidenceLevel(1)).toBe("verified");
    expect(confidenceLevel(VERIFIED_THRESHOLD)).toBe("verified");
    expect(confidenceLevel(VERIFIED_THRESHOLD - 0.01)).toBe("partial");
    expect(confidenceLevel(PARTIAL_THRESHOLD)).toBe("partial");
    expect(confidenceLevel(PARTIAL_THRESHOLD - 0.01)).toBe("unverified");
  });

  it("leaves checks fully verified when every probe succeeded", () => {
    const assessment = assessCheckConfidence(
      "seo",
      "robots.txt",
      signals({ probeStates: [probe({ ok: true, status: 200 })] })
    );
    expect(assessment).toEqual({ confidence: 1, level: "verified" });
  });

  it("downgrades checks whose probe was blocked by a WAF", () => {
    const blocked = signals({
      probeStates: [probe({ id: "robots", code: "waf_blocked", status: 403 })],
    });
    const assessment = assessCheckConfidence("seo", "robots.txt", blocked);
    expect(assessment.confidence).toBe(0.3);
    expect(assessment.level).toBe("unverified");
    expect(assessment.note).toContain("WAF");

    // Other checks in the same category are unaffected.
    expect(assessCheckConfidence("seo", "Title tag", blocked)).toMatchObject({
      confidence: 1,
      level: "verified",
    });
  });

  it("treats a WAF-challenged main document as unverified everywhere", () => {
    const challenge = signals({
      probeStates: [
        probe({
          id: "main-document",
          surface: "Primary page response",
          status: 429,
          code: "waf_blocked",
        }),
      ],
    });
    for (const [category, label] of [
      ["security-headers", "Content Security Policy"],
      ["seo", "Title tag"],
      ["performance", "Response time"],
    ]) {
      const assessment = assessCheckConfidence(category, label, challenge);
      expect(assessment.confidence).toBe(0.3);
      expect(assessment.note).toContain("challenge response");
    }
  });

  it("recognises timeouts, redirect loops and TLS failures as blind spots", () => {
    const spots = deriveBlindSpots(
      signals({
        probeStates: [
          probe({ id: "sitemap", surface: "sitemap.xml", status: 0, code: "timeout" }),
          probe({
            id: "http-redirect",
            surface: "Plain HTTP redirect",
            status: 0,
            code: "redirect_loop",
          }),
          probe({ id: "tls", surface: "TLS handshake & certificate", status: 0, code: "tls_error" }),
          probe({ id: "options", surface: "HTTP methods", ok: true, status: 200 }),
        ],
      })
    );
    expect(spots.map((spot) => [spot.id, spot.kind])).toEqual([
      ["probe:sitemap", "timeout"],
      ["probe:http-redirect", "redirect_loop"],
      ["probe:tls", "tls_error"],
    ]);
    for (const spot of spots) {
      expect(spot.reason.length).toBeGreaterThan(10);
      expect(spot.impact.length).toBeGreaterThan(20);
      expect(spot.affectedChecks.length).toBeGreaterThan(0);
    }
    expect(spots[0].reason).toContain("timed out");
  });

  it("flags truncated HTML and sampled outbound links", () => {
    const spots = deriveBlindSpots(
      signals({
        htmlTruncated: true,
        linksFoundCount: 50,
        links: [],
      })
    );
    expect(spots.some((spot) => spot.id === "probe:html-truncated" && spot.kind === "truncated")).toBe(
      true
    );
    expect(spots.some((spot) => spot.id === "links-sample")).toBe(true);
  });

  it("reduces confidence for truncated HTML, except for wire-level categories", () => {
    const truncated = signals({ htmlTruncated: true });
    const seo = assessCheckConfidence("seo", "Title tag", truncated);
    expect(seo.confidence).toBe(0.6);
    expect(seo.level).toBe("partial");
    expect(assessCheckConfidence("tls", "HSTS header", truncated).confidence).toBe(1);
    expect(assessCheckConfidence("email-auth", "SPF record", truncated).confidence).toBe(1);
    expect(assessCheckConfidence("dns-security", "DNSSEC", truncated).confidence).toBe(1);
  });

  it("reduces broken-link confidence when only a sample was probed", () => {
    const sampled = signals({
      linksFoundCount: 40,
      links: [
        { href: "https://example.com/a", internal: true, external: false, ok: true, status: 200, blocked: false },
      ],
    });
    const assessment = assessCheckConfidence("broken-links", "Broken links", sampled);
    expect(assessment.confidence).toBe(0.7);
    expect(assessment.level).toBe("partial");
    expect(assessment.note).toContain("first 1 of 40");
  });

  it("builds an aggregate ledger and skips skipped checks", () => {
    const ledger = buildConfidenceLedger(
      [
        {
          id: "seo",
          items: [
            { label: "Title tag", status: "pass", detail: "", confidence: 1, confidenceLevel: "verified" },
            {
              label: "robots.txt",
              status: "pass",
              detail: "",
              confidence: 0.3,
              confidenceLevel: "unverified",
              confidenceNote: "Blocked",
            },
            { label: "Skipped one", status: "skipped", detail: "", confidence: 0 },
          ],
        },
        {
          id: "performance",
          items: [
            { label: "Response time", status: "warn", detail: "", confidence: 0.6, confidenceLevel: "partial" },
          ],
        },
      ],
      signals({
        probeStates: [probe({ id: "robots", code: "waf_blocked" })],
      })
    );

    expect(ledger.total).toBe(3);
    expect(ledger.verified).toBe(1);
    expect(ledger.partial).toBe(1);
    expect(ledger.unverified).toBe(1);
    expect(ledger.overall).toBeCloseTo((1 + 0.3 + 0.6) / 3, 2);
    expect(ledger.level).toBe("partial");
    expect(ledger.entries.find((entry) => entry.check === "robots.txt")?.note).toBe("Blocked");
    expect(ledger.blindSpots).toHaveLength(1);
  });

  it("weights category scores by confidence so uncertain passes cannot inflate scores", () => {
    const spec: CatalogCategory = { id: "x", title: "X", description: "", checks: [] };
    const fullyVerified: CheckItem[] = [
      { label: "a", status: "pass", detail: "", confidence: 1 },
      { label: "b", status: "pass", detail: "", confidence: 1 },
    ];
    expect(scoreCategory(spec, fullyVerified)).toMatchObject({
      score: 10,
      passed: 2,
      total: 2,
      confidence: 1,
    });

    // 1 full pass + 1 low-confidence pass + 1 warn + 1 fail.
    const mixed: CheckItem[] = [
      { label: "a", status: "pass", detail: "", confidence: 1 },
      { label: "b", status: "pass", detail: "", confidence: 0.3 },
      { label: "c", status: "warn", detail: "", confidence: 1 },
      { label: "d", status: "fail", detail: "", confidence: 1 },
      { label: "e", status: "skipped", detail: "", confidence: 0 },
    ];
    const scored = scoreCategory(spec, mixed);
    // points = 1 + 0.3 + 0.5 + 0 = 1.8 over 4 scored checks -> 4.5/10
    expect(scored.score).toBe(4.5);
    expect(scored.passed).toBe(2);
    expect(scored.total).toBe(4);
    expect(scored.confidence).toBeCloseTo(0.83, 2);
  });

  it("scores an unverified pass lower than a verified one", () => {
    const spec: CatalogCategory = { id: "x", title: "X", description: "", checks: [] };
    const verified = scoreCategory(spec, [
      { label: "a", status: "pass", detail: "", confidence: 1 },
    ]);
    const unverified = scoreCategory(spec, [
      { label: "a", status: "pass", detail: "", confidence: 0.3 },
    ]);
    expect(verified.score).toBe(10);
    expect(unverified.score).toBe(3);
  });
});
