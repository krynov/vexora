import { describe, expect, it } from "vitest";
import { SCAN_STAGES, formatScanElapsed, scanTargetLabel } from "./scan-stages";

describe("scan stages", () => {
  it("defines four concise, unique live stages", () => {
    expect(SCAN_STAGES).toHaveLength(4);
    expect(new Set(SCAN_STAGES.map((stage) => stage.label)).size).toBe(4);
    expect(SCAN_STAGES.map((stage) => stage.label)).toEqual([
      "DNS & routing",
      "TLS & certificate",
      "HTTP security headers",
      "Metadata & audit rules",
    ]);
    for (const stage of SCAN_STAGES) {
      expect(stage.telemetry.length).toBeGreaterThan(0);
    }
  });
});

describe("scanTargetLabel", () => {
  it("shows host and path without protocol or trailing slash", () => {
    expect(scanTargetLabel("https://example.com/")).toBe("example.com");
    expect(scanTargetLabel("https://www.example.com/blog/")).toBe("www.example.com/blog");
    expect(scanTargetLabel("example.com/pricing")).toBe("example.com/pricing");
  });

  it("keeps non-default ports and falls back safely", () => {
    expect(scanTargetLabel("http://localhost:3000/audit")).toBe("localhost:3000/audit");
    expect(scanTargetLabel("   ")).toBe("target");
    expect(scanTargetLabel("not a url")).toBe("not a url");
  });
});

describe("formatScanElapsed", () => {
  it("formats with one decimal and clamps invalid values", () => {
    expect(formatScanElapsed(0)).toBe("0.0s");
    expect(formatScanElapsed(0.4)).toBe("0.4s");
    expect(formatScanElapsed(1.2)).toBe("1.2s");
    expect(formatScanElapsed(12.34)).toBe("12.3s");
    expect(formatScanElapsed(-1)).toBe("0.0s");
    expect(formatScanElapsed(Number.NaN)).toBe("0.0s");
  });
});
