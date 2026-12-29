import { describe, expect, it } from "vitest";
import { attachSnapshot, buildSnapshotDelta, computeSnapshotHash } from "./snapshot";
import type { AuditCategory, AuditResult } from "./types";

function category(
  id: string,
  score: number,
  items: AuditCategory["items"]
): AuditCategory {
  return {
    id,
    title: id.toUpperCase(),
    description: "",
    score,
    passed: items.filter((item) => item.status === "pass").length,
    total: items.filter((item) => item.status !== "skipped").length,
    items,
  };
}

function audit(overrides: Partial<AuditResult> = {}): AuditResult {
  return {
    requestedUrl: "https://example.com/",
    finalUrl: "https://example.com/",
    hostname: "example.com",
    fetchedAt: "2026-01-01T00:00:00.000Z",
    responseTimeMs: 120,
    overallScore: 7.5,
    categories: [
      category("seo", 8, [
        { label: "Title tag", status: "pass", detail: "Good" },
        { label: "Canonical", status: "warn", detail: "Missing" },
      ]),
      category("security-headers", 7, [
        { label: "CSP", status: "fail", detail: "Missing" },
        { label: "HSTS", status: "pass", detail: "Present" },
      ]),
    ],
    fixes: [],
    ...overrides,
  };
}

describe("deterministic snapshot hashing", () => {
  it("produces a stable SHA-256 hex hash independent of timestamps and response time", () => {
    const first = computeSnapshotHash(audit());
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(computeSnapshotHash(audit())).toBe(first);

    const later = audit({ fetchedAt: "2026-12-31T23:59:59.000Z", responseTimeMs: 999 });
    expect(computeSnapshotHash(later)).toBe(first);

    // Item order in the input and category order do not change the hash.
    const reordered = audit({
      categories: [
        category("security-headers", 7, [
          { label: "HSTS", status: "pass", detail: "Changed detail text" },
          { label: "CSP", status: "fail", detail: "Missing" },
        ]),
        category("seo", 8, [
          { label: "Canonical", status: "warn", detail: "Missing" },
          { label: "Title tag", status: "pass", detail: "Good" },
        ]),
      ],
    });
    expect(computeSnapshotHash(reordered)).toBe(first);
  });

  it("changes when real drift occurs (score, status, contradictions, honesty)", () => {
    const base = computeSnapshotHash(audit());
    expect(computeSnapshotHash(audit({ overallScore: 8.2 }))).not.toBe(base);

    const statusChanged = audit();
    statusChanged.categories = [
      category("seo", 8, [
        { label: "Title tag", status: "pass", detail: "Good" },
        { label: "Canonical", status: "pass", detail: "Fixed" },
      ]),
      statusChanged.categories[1],
    ];
    expect(computeSnapshotHash(statusChanged)).not.toBe(base);

    expect(
      computeSnapshotHash(
        audit({
          contradictions: [
            {
              id: "cache:no-store-with-reuse",
              kind: "caching",
              severity: "fail",
              title: "x",
              detail: "y",
              evidence: [],
            },
          ],
        })
      )
    ).not.toBe(base);

    expect(computeSnapshotHash(audit({ hostname: "other.example" }))).not.toBe(base);
  });
});

describe("snapshot deltas", () => {
  it("reports an explicit baseline when there is no earlier audit", () => {
    const current = audit();
    const delta = buildSnapshotDelta(current, null);
    expect(delta.baseline).toBe(true);
    expect(delta.changed).toBe(false);
    expect(delta.previousHash).toBeNull();
    expect(delta.currentHash).toBe(computeSnapshotHash(current));
    expect(delta.scoreDelta).toBe(0);
    expect(delta.categoryChanges).toEqual([]);
    expect(delta.addedIssues).toEqual([]);
    expect(delta.resolvedIssues).toEqual([]);
    expect(delta.summary).toMatch(/baseline/i);
  });

  it("reports no drift for identical scored snapshots despite different metadata", () => {
    const previous = audit();
    const current = audit({ fetchedAt: "2026-02-02T00:00:00.000Z", responseTimeMs: 500 });
    const delta = buildSnapshotDelta(current, previous);
    expect(delta.baseline).toBe(false);
    expect(delta.changed).toBe(false);
    expect(delta.previousHash).toBe(computeSnapshotHash(previous));
    expect(delta.scoreDelta).toBe(0);
    expect(delta.summary).toMatch(/no drift/i);
  });

  it("detects real drift with score, category and issue changes", () => {
    const previous = audit();
    const current = audit({
      overallScore: 9,
      categories: [
        category("seo", 9, [
          { label: "Title tag", status: "pass", detail: "Good" },
          { label: "Canonical", status: "pass", detail: "Fixed" },
        ]),
        category("security-headers", 7, [
          { label: "CSP", status: "fail", detail: "Missing" },
          { label: "HSTS", status: "warn", detail: "Short max-age" },
        ]),
      ],
    });

    const delta = buildSnapshotDelta(current, previous);
    expect(delta.baseline).toBe(false);
    expect(delta.changed).toBe(true);
    expect(delta.previousHash).toBe(computeSnapshotHash(previous));
    expect(delta.currentHash).toBe(computeSnapshotHash(current));
    expect(delta.scoreDelta).toBe(1.5);
    expect(delta.categoryChanges).toEqual([
      { id: "seo", title: "SEO", previous: 8, current: 9, delta: 1 },
    ]);
    expect(delta.resolvedIssues).toEqual(["SEO: Canonical"]);
    expect(delta.addedIssues).toEqual(["SECURITY-HEADERS: HSTS"]);
    expect(delta.summary).toContain("+1.5");
    expect(delta.summary).toContain("Snapshot drift");
  });

  it("attaches hash, previous hash and delta without mutating the input", () => {
    const previous = audit({ overallScore: 6.5 });
    const current = audit();
    const attached = attachSnapshot(current, previous);
    expect(attached.snapshotHash).toBe(computeSnapshotHash(current));
    expect(attached.previousSnapshotHash).toBe(computeSnapshotHash(previous));
    expect(attached.snapshotDelta?.changed).toBe(true);
    expect(attached.snapshotDelta?.scoreDelta).toBe(1);
    expect(current.snapshotHash).toBeUndefined();

    const baseline = attachSnapshot(current, null);
    expect(baseline.previousSnapshotHash).toBeNull();
    expect(baseline.snapshotDelta?.baseline).toBe(true);
  });
});
