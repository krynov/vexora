import { describe, expect, it } from "vitest";
import type { PlanAuditLog } from "./audit-log";
import {
  PLAN_AUDIT_CSV_COLUMNS,
  auditCsvFilename,
  planAuditLogsToCsv,
} from "./audit-csv";

const CREATED_AT = Date.UTC(2026, 0, 1, 12, 0, 0);
const EXPIRES_AT = Date.UTC(2026, 0, 31, 0, 0, 0);
const HEADER = PLAN_AUDIT_CSV_COLUMNS.join(",");

function makeLog(overrides: Partial<PlanAuditLog> = {}): PlanAuditLog {
  return {
    id: "log-1",
    uid: "user-1",
    action: "assign",
    source: "admin_plans",
    actor: "admin_session",
    note: "Paid via bank",
    ticketRef: "VX-ABC123",
    eventId: null,
    before: {
      plan: "free",
      effectivePlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
    },
    after: {
      plan: "growth",
      planExpiresAt: EXPIRES_AT,
      billingProvider: "manual",
    },
    createdAt: CREATED_AT,
    ...overrides,
  };
}

function rowFor(log: PlanAuditLog): string {
  return planAuditLogsToCsv([log]).split("\r\n")[1] ?? "";
}

describe("PLAN_AUDIT_CSV_COLUMNS", () => {
  it("exports the stable column order", () => {
    expect([...PLAN_AUDIT_CSV_COLUMNS]).toEqual([
      "id",
      "createdAt",
      "uid",
      "action",
      "source",
      "actor",
      "ticketRef",
      "eventId",
      "beforePlan",
      "beforeEffectivePlan",
      "beforePlanExpiresAt",
      "beforeBillingProvider",
      "beforeExpired",
      "afterPlan",
      "afterPlanExpiresAt",
      "afterBillingProvider",
      "note",
    ]);
    expect(planAuditLogsToCsv([])).toBe(HEADER);
  });
});

describe("planAuditLogsToCsv", () => {
  it("serialises every column with CRLF line endings and ISO timestamps", () => {
    const csv = planAuditLogsToCsv([makeLog()]);
    const lines = csv.split("\r\n");

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(HEADER);
    expect(lines[1]).toBe(
      [
        "log-1",
        "2026-01-01T12:00:00.000Z",
        "user-1",
        "assign",
        "admin_plans",
        "admin_session",
        "VX-ABC123",
        "",
        "free",
        "free",
        "",
        "none",
        "false",
        "growth",
        "2026-01-31T00:00:00.000Z",
        "manual",
        "Paid via bank",
      ].join(",")
    );
    // No lone LF or CR line endings sneaking in.
    expect(csv.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("preserves the given row order", () => {
    const csv = planAuditLogsToCsv([
      makeLog({ id: "log-1" }),
      makeLog({ id: "log-2", eventId: "evt-1", ticketRef: null, note: "" }),
      makeLog({ id: "log-3" }),
    ]);
    const ids = csv
      .split("\r\n")
      .slice(1)
      .map((line) => line.split(",")[0]);
    expect(ids).toEqual(["log-1", "log-2", "log-3"]);

    const secondRow = csv.split("\r\n")[2] ?? "";
    expect(secondRow.split(",")[6]).toBe("");
    expect(secondRow.split(",")[7]).toBe("evt-1");
    expect(secondRow.endsWith(",manual,")).toBe(true);
    expect(secondRow.split(",").at(-1)).toBe("");
  });

  it("renders expired flags, before expiry and clearing to Free", () => {
    const log = makeLog({
      action: "downgrade",
      source: "webhook",
      actor: "system",
      ticketRef: null,
      note: "",
      before: {
        plan: "pro",
        effectivePlan: "pro",
        planExpiresAt: Date.UTC(2026, 2, 15, 8, 30, 0),
        billingProvider: "lemonsqueezy",
        expired: true,
      },
      after: { plan: "free", planExpiresAt: null, billingProvider: "none" },
    });
    const cells = rowFor(log).split(",");
    expect(cells.slice(8)).toEqual([
      "pro",
      "pro",
      "2026-03-15T08:30:00.000Z",
      "lemonsqueezy",
      "true",
      "free",
      "",
      "none",
      "",
    ]);
  });

  it("quotes cells containing commas, quotes or line breaks per RFC 4180", () => {
    expect(rowFor(makeLog({ note: 'Hello, "world"' })).endsWith(',"Hello, ""world"""')).toBe(true);
    expect(rowFor(makeLog({ note: "Line one\nLine two" })).endsWith(',"Line one\nLine two"')).toBe(true);
    const csvWithCrlfNote = planAuditLogsToCsv([
      makeLog({ note: "Line one\r\nLine two" }),
    ]);
    expect(csvWithCrlfNote.endsWith(',"Line one\r\nLine two"')).toBe(true);
    expect(rowFor(makeLog({ actor: "Ada, Admin" }))).toContain(',"Ada, Admin",');
    expect(rowFor(makeLog({ note: 'plain "quote"' })).endsWith(',"plain ""quote"""')).toBe(true);
    // Plain values stay unquoted.
    expect(rowFor(makeLog({ note: "Paid via bank" })).endsWith(",Paid via bank")).toBe(true);
  });

  it("guards spreadsheet formula prefixes on text cells", () => {
    const cases: Array<[string, string]> = [
      ["=SUM(A1:A2)", "'=SUM(A1:A2)"],
      ["+1+1", "'+1+1"],
      ["-2+3", "'-2+3"],
      ["@SUM(A1:A2)", "'@SUM(A1:A2)"],
      ["\tcmd", "'\tcmd"],
    ];
    for (const [note, expected] of cases) {
      const row = rowFor(makeLog({ note }));
      expect(row.endsWith(`,${expected}`)).toBe(true);
      expect(row.endsWith(`,${note}`)).toBe(false);
    }

    // A formula that also needs quoting because of a comma/quote.
    expect(rowFor(makeLog({ note: '=HYPERLINK("x,y")' })).endsWith(
      ',"\'=HYPERLINK(""x,y"")"'
    )).toBe(true);

    // The guard applies to every text cell, not just the note.
    expect(rowFor(makeLog({ actor: "=admin" })).split(",")[5]).toBe("'=admin");
    expect(rowFor(makeLog({ note: "total = 5" })).endsWith(",total = 5")).toBe(true);
  });

  it("does not treat non-string values (booleans, numbers) as formula text", () => {
    const row = rowFor(makeLog({ note: "" }));
    const cells = row.split(",");
    expect(cells[12]).toBe("false"); // beforeExpired boolean
    expect(cells[12]).not.toContain("'");
    expect(cells[1]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("renders missing, NaN or invalid timestamps as empty cells", () => {
    const nanExpiry = makeLog({
      after: { plan: "pro", planExpiresAt: Number.NaN, billingProvider: "manual" },
    });
    expect(rowFor(nanExpiry).split(",")[14]).toBe("");

    const negative = makeLog({
      before: {
        plan: "free",
        effectivePlan: "free",
        planExpiresAt: null,
        billingProvider: "none",
        expired: false,
      },
      after: { plan: "pro", planExpiresAt: null, billingProvider: "manual" },
    });
    const cells = rowFor(negative).split(",");
    expect(cells[10]).toBe("");
    expect(cells[14]).toBe("");
  });
});

describe("auditCsvFilename", () => {
  it("uses the UTC calendar day", () => {
    expect(auditCsvFilename(Date.UTC(2026, 11, 26, 23, 59, 59))).toBe(
      "vexora-plan-audit-2026-12-26.csv"
    );
    expect(auditCsvFilename(Date.UTC(2026, 11, 27, 0, 0, 0))).toBe(
      "vexora-plan-audit-2026-12-27.csv"
    );
  });

  it("falls back to 'export' for an invalid date", () => {
    expect(auditCsvFilename(Number.NaN)).toBe("vexora-plan-audit-export.csv");
  });

  it("defaults to today's UTC date", () => {
    expect(auditCsvFilename()).toMatch(
      /^vexora-plan-audit-\d{4}-\d{2}-\d{2}\.csv$/
    );
  });
});
