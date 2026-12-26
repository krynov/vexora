import { describe, expect, it } from "vitest";
import {
  initialContactTopic,
  normalizeUpgradeMethod,
  parseContactUpgradeQuery,
} from "./upgrade";

describe("contact upgrade query", () => {
  it("parses a crypto Standard upgrade request and prefills the message", () => {
    const context = parseContactUpgradeQuery({
      topic: "upgrade",
      plan: "growth",
      method: "crypto",
    });
    expect(context).not.toBeNull();
    expect(context).toMatchObject({
      plan: "growth",
      planName: "Standard",
      priceLabel: "$5.00",
      auditsPerDay: 5,
      method: "crypto",
      methodLabel: "Crypto payment",
    });
    expect(context?.defaultMessage).toContain("Standard plan");
    expect(context?.defaultMessage).toContain("$5.00/mo");
    expect(context?.defaultMessage).toContain("5 audits/day");
    expect(context?.defaultMessage).toContain("pay with crypto");
  });

  it("maps local, other, pk, bank and transfer methods to the manual rail", () => {
    for (const method of ["local", "other", "pk", "bank", "transfer", " LOCAL "]) {
      expect(normalizeUpgradeMethod(method)).toBe("local");
    }
    const context = parseContactUpgradeQuery({
      topic: "upgrade",
      plan: "pro",
      method: "local",
    });
    expect(context).toMatchObject({
      plan: "pro",
      planName: "Pro",
      priceLabel: "$15.00",
      auditsPerDay: 8,
      method: "local",
      methodLabel: "Local / PK transfer",
    });
    expect(context?.defaultMessage).toContain("Pro plan");
    expect(context?.defaultMessage).toContain("local / PK transfer");
  });

  it("defaults missing or unknown methods to global checkout", () => {
    expect(normalizeUpgradeMethod(undefined)).toBe("global");
    expect(normalizeUpgradeMethod("wire")).toBe("global");
    const context = parseContactUpgradeQuery({ topic: "upgrade", plan: "growth" });
    expect(context?.method).toBe("global");
    expect(context?.methodLabel).toBe("Global checkout");
    expect(context?.defaultMessage).toContain("global checkout");
  });

  it("accepts the plan without a topic and normalises array query values", () => {
    const context = parseContactUpgradeQuery({
      topic: ["upgrade", "general"],
      plan: ["PRO"],
      method: ["crypto"],
    });
    expect(context).toMatchObject({ plan: "pro", method: "crypto" });
    expect(parseContactUpgradeQuery({ plan: "growth" })).toMatchObject({ plan: "growth" });
  });

  it("returns null for unrelated or incomplete queries", () => {
    expect(parseContactUpgradeQuery({})).toBeNull();
    expect(parseContactUpgradeQuery({ topic: "bug", plan: "growth" })).toMatchObject({
      plan: "growth",
    });
    expect(parseContactUpgradeQuery({ topic: "upgrade" })).toBeNull();
    expect(parseContactUpgradeQuery({ topic: "upgrade", plan: "free" })).toBeNull();
    expect(parseContactUpgradeQuery({ topic: "upgrade", plan: "enterprise" })).toBeNull();
  });

  it("selects the initial contact topic from supported query values", () => {
    expect(initialContactTopic({ topic: "upgrade" })).toBe("upgrade");
    expect(initialContactTopic({ topic: "PRO" })).toBe("pro");
    expect(initialContactTopic({ topic: ["upgrade"] })).toBe("upgrade");
    expect(initialContactTopic({ topic: "bug" })).toBeUndefined();
    expect(initialContactTopic({})).toBeUndefined();
  });
});
