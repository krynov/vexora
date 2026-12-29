import { describe, expect, it } from "vitest";
import { badgeColor, normaliseBadgeScore } from "./badge";
import {
  decodeShare,
  encodeShare,
  htmlBadge,
  markdownBadge,
  readShareHash,
  readShareTrackingId,
  shareLookupHref,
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

  it("carries the snapshot hash and compact delta only when present", () => {
    const hash = "a".repeat(64);
    const previousHash = "b".repeat(64);
    const summary =
      "Snapshot drift: overall score 7.2 -> 9.8 (+2.6); 1 new issue(s), 0 resolved, 1 category score change(s).";
    const withSnapshot: AuditResult = {
      ...result,
      snapshotHash: hash,
      previousSnapshotHash: previousHash,
      snapshotDelta: {
        baseline: false,
        changed: true,
        currentHash: hash,
        previousHash,
        scoreDelta: 2.6,
        categoryChanges: [{ id: "seo", title: "SEO", previous: 6.9, current: 9.5, delta: 2.6 }],
        addedIssues: ["SEO: Canonical"],
        resolvedIssues: [],
        summary,
      },
    };

    const payload = toSharePayload(withSnapshot);
    expect(payload).toMatchObject({
      sh: hash,
      ph: previousHash,
      dt: { b: 0, c: 1, sd: 2.6, ad: 1, rs: 0, s: summary },
    });
    // Full drift details stay out of the share URL — only counts + summary.
    expect(JSON.stringify(payload)).not.toContain("Canonical");
    expect(decodeShare(encodeShare(payload))).toEqual(payload);

    const baseline = toSharePayload({
      ...result,
      snapshotHash: hash,
      previousSnapshotHash: null,
      snapshotDelta: {
        baseline: true,
        changed: false,
        currentHash: hash,
        previousHash: null,
        scoreDelta: 0,
        categoryChanges: [],
        addedIssues: [],
        resolvedIssues: [],
        summary: "Baseline snapshot: no earlier audit of this host is stored yet.",
      },
    });
    expect(baseline).toMatchObject({ sh: hash, ph: null, dt: { b: 1, c: 0, sd: 0 } });
    expect(decodeShare(encodeShare(baseline))).toEqual(baseline);
  });

  it("drops malformed snapshot metadata instead of widening the payload", () => {
    const decoded = decodeShare(
      encodeShare({
        ...toSharePayload(result),
        sh: "not-a-hash",
        ph: "also-not-a-hash",
        dt: { b: 9, c: 1, sd: 1, ad: 0, rs: 0, s: "bad" } as unknown as never,
      })
    );
    expect(decoded).not.toBeNull();
    expect(decoded?.sh).toBeUndefined();
    expect(decoded?.dt).toBeUndefined();
    expect(decoded?.ph).toBeUndefined();
    // Delta values are clamped and truncated on the way in.
    const clamped = decodeShare(
      encodeShare({
        ...toSharePayload(result),
        sh: "c".repeat(64),
        dt: { b: 0, c: 1, sd: 99, ad: -4, rs: 5000, s: "x".repeat(400) },
      })
    );
    expect(clamped?.sh).toBe("c".repeat(64));
    expect(clamped?.dt).toMatchObject({ sd: 10, ad: 0, rs: 999 });
    expect(clamped?.dt?.s.length).toBe(180);
  });

  it("attaches a verified tracking ID to share links and reads it back", () => {
    const trackingId = `vx_${"a".repeat(20)}${"b".repeat(16)}`;
    const link = shareUrl("https://vexora.test/", result, trackingId);
    expect(link.startsWith(`https://vexora.test/share?tid=${trackingId}#r=`)).toBe(true);
    expect(readShareHash(new URL(link).hash)).toMatchObject({ h: "example.com" });
    expect(readShareTrackingId(link)).toBe(trackingId);
    expect(readShareTrackingId(`/share?tid=${trackingId.toUpperCase()}#r=abc`)).toBe(trackingId);
    expect(readShareTrackingId(`?tab=score&tid=${trackingId}`)).toBe(trackingId);
    expect(readShareTrackingId("/share")).toBeNull();
    expect(readShareTrackingId(`/share?tid=vx_bad`)).toBeNull();
    expect(shareLookupHref(trackingId)).toBe(`/share?tid=${trackingId}`);

    // Malformed tracking IDs are ignored rather than copied into the link.
    expect(shareUrl("https://vexora.test", result, "vx_bad")).toBe(
      "https://vexora.test/share#r=" + encodeShare(toSharePayload(result))
    );
    expect(shareUrl("https://vexora.test", result, null)).not.toContain("tid=");
    expect(shareUrl("https://vexora.test", result)).not.toContain("tid=");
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
