import { describe, expect, it } from "vitest";
import { LOOKUP_ERROR, resolveLookupInput } from "./lookup";
import { createTrackingId } from "./tracking";

describe("footer tracking / reference lookup resolver", () => {
  it("routes a vx_ tracking ID to the share lookup page", () => {
    const id = createTrackingId();
    expect(resolveLookupInput(id)).toEqual({
      ok: true,
      kind: "share",
      id,
      href: `/share?tid=${id}`,
    });
    // Pasted IDs are normalised (whitespace + case) before routing.
    expect(resolveLookupInput(`  ${id.toUpperCase()}  `)).toEqual({
      ok: true,
      kind: "share",
      id,
      href: `/share?tid=${id}`,
    });
  });

  it("routes a VX-XXXXXX ticket reference to the contact tracker", () => {
    expect(resolveLookupInput("VX-ABC123")).toEqual({
      ok: true,
      kind: "ticket",
      id: "VX-ABC123",
      href: "/track?ref=VX-ABC123",
    });
    expect(resolveLookupInput("  vx-abc123  ")).toEqual({
      ok: true,
      kind: "ticket",
      id: "VX-ABC123",
      href: "/track?ref=VX-ABC123",
    });
  });

  it("rejects empty input with a specific prompt", () => {
    for (const raw of ["", "   "]) {
      const result = resolveLookupInput(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toMatch(/Enter a tracking ID .*or a ticket reference/i);
      }
    }
  });

  it("rejects malformed IDs without guessing a destination", () => {
    for (const raw of [
      "vx_123",
      "vx_zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
      "VX-123",
      "VX-ABC12G",
      "ABC123",
      "https://example.com",
      "vx_short",
    ]) {
      const result = resolveLookupInput(raw);
      expect(result.ok, raw).toBe(false);
      if (!result.ok) expect(result.error).toBe(LOOKUP_ERROR);
    }
  });
});
