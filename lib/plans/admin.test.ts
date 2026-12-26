import { describe, expect, it } from "vitest";
import { DAY_MS } from "./config";
import { parseAdminPlanRequest } from "./admin";

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

describe("parseAdminPlanRequest", () => {
  it("accepts a uid with extendDays and defaults the billing provider", () => {
    const result = parseAdminPlanRequest(
      { uid: " user-1 ", plan: " growth ", extendDays: 30, note: "  PK transfer  " },
      NOW
    );
    expect(result).toEqual({
      ok: true,
      value: {
        uid: "user-1",
        plan: "growth",
        extendDays: 30,
        billingProvider: "manual",
        note: "PK transfer",
      },
    });
  });

  it("accepts days as an alias and string numbers", () => {
    const result = parseAdminPlanRequest(
      { uid: "user-1", plan: "pro", days: "14" },
      NOW
    );
    expect(result).toMatchObject({
      ok: true,
      value: { uid: "user-1", plan: "pro", extendDays: 14 },
    });
  });

  it("accepts an email target instead of a uid", () => {
    const result = parseAdminPlanRequest(
      { email: "  Owner@Example.com ", plan: "pro" },
      NOW
    );
    expect(result).toMatchObject({
      ok: true,
      value: { email: "owner@example.com", plan: "pro" },
    });
    if (result.ok) expect("uid" in result.value).toBe(false);
  });

  it("treats identifier as an email when it contains @, otherwise a uid", () => {
    expect(
      parseAdminPlanRequest({ identifier: "a@b.co", plan: "growth" }, NOW)
    ).toMatchObject({ ok: true, value: { email: "a@b.co" } });
    expect(
      parseAdminPlanRequest({ identifier: "uid-123", plan: "growth" }, NOW)
    ).toMatchObject({ ok: true, value: { uid: "uid-123" } });
  });

  it("normalises a ticket reference and rejects malformed ones", () => {
    const withTicket = parseAdminPlanRequest(
      { uid: "user-1", plan: "growth", ticketRef: " vx-fa6d97 " },
      NOW
    );
    expect(withTicket).toMatchObject({
      ok: true,
      value: { ticketRef: "VX-FA6D97" },
    });

    expect(
      parseAdminPlanRequest({ uid: "user-1", plan: "growth", ticketRef: "VX-123" }, NOW)
    ).toMatchObject({ ok: false, code: "invalid_ticket_ref" });
    expect(
      parseAdminPlanRequest({ uid: "user-1", plan: "growth", ticketRef: 42 }, NOW)
    ).toMatchObject({ ok: false, code: "invalid_ticket_ref" });
  });

  it("clears the provider for free and rejects conflicting identifiers", () => {
    expect(
      parseAdminPlanRequest(
        { uid: "user-1", plan: "free", billingProvider: "manual" },
        NOW
      )
    ).toMatchObject({
      ok: true,
      value: { plan: "free", billingProvider: "none" },
    });

    expect(
      parseAdminPlanRequest(
        { uid: "user-1", email: "user@example.com", plan: "growth" },
        NOW
      )
    ).toMatchObject({ ok: false, code: "invalid_identifier" });
    expect(
      parseAdminPlanRequest({ email: "not-an-email", plan: "growth" }, NOW)
    ).toMatchObject({ ok: false, code: "invalid_email" });
  });

  it("accepts a future expiry for paid plans and rejects past expiries", () => {
    expect(
      parseAdminPlanRequest(
        { uid: "user-1", plan: "pro", planExpiresAt: NOW + 10 * DAY_MS },
        NOW
      )
    ).toMatchObject({
      ok: true,
      value: { planExpiresAt: NOW + 10 * DAY_MS },
    });

    expect(
      parseAdminPlanRequest({ uid: "user-1", plan: "pro", planExpiresAt: NOW }, NOW)
    ).toMatchObject({ ok: false, code: "expiry_in_past" });
  });
});
