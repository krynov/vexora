import { describe, expect, it } from "vitest";
import { isSavedReport, listSavedReportsFrom, type SavedReport } from "./store";

function report(id: string, savedAt: string): SavedReport {
  return {
    id,
    savedAt,
    result: { hostname: "example.com" },
  } as unknown as SavedReport;
}

describe("isSavedReport", () => {
  it("accepts a well-formed saved report", () => {
    expect(isSavedReport(report("a", "2026-01-01T00:00:00.000Z"))).toBe(true);
  });

  it("rejects values without an id, timestamp or hostname", () => {
    expect(isSavedReport(null)).toBe(false);
    expect(isSavedReport("report")).toBe(false);
    expect(isSavedReport({ id: "a", savedAt: "2026-01-01" })).toBe(false);
    expect(isSavedReport({ id: "a", savedAt: "2026-01-01", result: {} })).toBe(false);
  });
});

describe("listSavedReportsFrom", () => {
  it("returns an empty list for empty or invalid storage", () => {
    expect(listSavedReportsFrom("")).toEqual([]);
    expect(listSavedReportsFrom("{not json")).toEqual([]);
    expect(listSavedReportsFrom('{"reports":[]}')).toEqual([]);
  });

  it("filters invalid entries and sorts newest first", () => {
    const raw = JSON.stringify([
      report("old", "2025-06-01T10:00:00.000Z"),
      { id: 42 },
      report("new", "2026-06-01T10:00:00.000Z"),
    ]);

    expect(listSavedReportsFrom(raw).map((item) => item.id)).toEqual(["new", "old"]);
  });

  it("reuses the parsed array for the same raw snapshot", () => {
    const raw = JSON.stringify([report("a", "2026-01-01T00:00:00.000Z")]);
    const first = listSavedReportsFrom(raw);
    const second = listSavedReportsFrom(raw);
    expect(second).toBe(first);
  });
});
