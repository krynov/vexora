import { describe, expect, it } from "vitest";
import {
  ADMIN_COMMANDS,
  filterAdminCommands,
  moveCommandSelection,
  type AdminCommand,
} from "./command-palette";

describe("ADMIN_COMMANDS", () => {
  it("covers the admin pages and the public pricing page", () => {
    expect(ADMIN_COMMANDS.map((command) => command.href)).toEqual([
      "/admin",
      "/admin/tickets",
      "/admin/plans",
      "/admin/audit",
      "/pricing",
    ]);
    expect(new Set(ADMIN_COMMANDS.map((command) => command.id)).size).toBe(
      ADMIN_COMMANDS.length
    );
  });

  it("gives every entry a label, description, group and searchable keywords", () => {
    for (const command of ADMIN_COMMANDS) {
      expect(command.label.trim()).not.toBe("");
      expect(command.description.trim()).not.toBe("");
      expect(command.keywords.length).toBeGreaterThan(0);
      expect(command.group).toBe(command.href === "/pricing" ? "Site" : "Admin");
    }
    const pricing = ADMIN_COMMANDS.find((command) => command.id === "pricing");
    expect(pricing).toMatchObject({ href: "/pricing", group: "Site" });
  });
});

describe("filterAdminCommands", () => {
  it("returns every command (as a fresh array) for an empty query", () => {
    const all = filterAdminCommands("");
    expect(all).toEqual(ADMIN_COMMANDS);
    expect(all).not.toBe(ADMIN_COMMANDS);
    expect(filterAdminCommands("   ")).toEqual(ADMIN_COMMANDS);
  });

  it("matches labels, hrefs, descriptions and keywords case-insensitively", () => {
    expect(filterAdminCommands("AUDIT").map((c) => c.id)).toEqual(["admin-audit"]);
    expect(filterAdminCommands("quota").map((c) => c.id)).toEqual(["admin-plans"]);
    expect(filterAdminCommands("csv").map((c) => c.id)).toEqual(["admin-audit"]);
    expect(filterAdminCommands("checkout").map((c) => c.id)).toEqual(["pricing"]);
    expect(filterAdminCommands("health").map((c) => c.id)).toEqual(["admin-overview"]);
    expect(filterAdminCommands("/admin/tickets").map((c) => c.id)).toEqual([
      "admin-tickets",
    ]);
  });

  it("requires all whitespace-separated tokens to match", () => {
    expect(filterAdminCommands("admin audit").map((c) => c.id)).toEqual([
      "admin-audit",
    ]);
    expect(filterAdminCommands("admin tickets").map((c) => c.id)).toEqual([
      "admin-tickets",
    ]);
    expect(filterAdminCommands("tickets pricing")).toEqual([]);
  });

  it("ranks exact and prefix label matches first", () => {
    expect(filterAdminCommands("plans").map((c) => c.id)).toEqual([
      "admin-plans",
      "pricing",
      "admin-tickets",
    ]);
    expect(filterAdminCommands("pricing").map((c) => c.id)).toEqual(["pricing"]);
    expect(filterAdminCommands("tick").map((c) => c.id)[0]).toBe("admin-tickets");
    expect(filterAdminCommands("plan").map((c) => c.id)[0]).toBe("admin-plans");
    expect(filterAdminCommands("pro").map((c) => c.id)).toEqual(["admin-plans"]);
  });

  it("keeps the original order for ties", () => {
    expect(filterAdminCommands("admin").map((c) => c.id)).toEqual([
      "admin-overview",
      "admin-tickets",
      "admin-plans",
      "admin-audit",
    ]);
  });

  it("uses the supplied command list when provided", () => {
    const custom: AdminCommand[] = [
      {
        id: "alpha",
        label: "Alpha",
        description: "First page",
        href: "/alpha",
        group: "Admin",
        keywords: ["one"],
      },
      {
        id: "beta",
        label: "Beta",
        description: "Second page",
        href: "/beta",
        group: "Site",
        keywords: ["two", "alpha-tag"],
      },
    ];
    expect(filterAdminCommands("alpha", custom).map((c) => c.id)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(filterAdminCommands("", custom)).toEqual(custom);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterAdminCommands("zzzz")).toEqual([]);
    expect(filterAdminCommands("tickets pricing")).toEqual([]);
  });
});

describe("moveCommandSelection", () => {
  it("returns -1 for an empty list", () => {
    expect(moveCommandSelection(0, 1, 0)).toBe(-1);
    expect(moveCommandSelection(-1, 1, 0)).toBe(-1);
    expect(moveCommandSelection(3, -1, -2)).toBe(-1);
  });

  it("moves down and up, wrapping at both ends", () => {
    expect(moveCommandSelection(0, 1, 3)).toBe(1);
    expect(moveCommandSelection(1, 1, 3)).toBe(2);
    expect(moveCommandSelection(2, 1, 3)).toBe(0);
    expect(moveCommandSelection(0, -1, 3)).toBe(2);
    expect(moveCommandSelection(2, -1, 3)).toBe(1);
  });

  it("handles a single-entry list and large deltas", () => {
    expect(moveCommandSelection(0, 1, 1)).toBe(0);
    expect(moveCommandSelection(0, -1, 1)).toBe(0);
    expect(moveCommandSelection(1, 5, 3)).toBe(0);
    expect(moveCommandSelection(0, -4, 3)).toBe(2);
  });

  it("starts at the first or last entry when there is no current selection", () => {
    expect(moveCommandSelection(-1, 1, 3)).toBe(0);
    expect(moveCommandSelection(-1, -1, 3)).toBe(2);
    expect(moveCommandSelection(-1, 2, 3)).toBe(0);
  });
});
