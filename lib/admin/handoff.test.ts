import { describe, expect, it } from "vitest";
import {
  PLAN_HANDOFF_PATH,
  buildPlanHandoffHref,
  readPlanHandoffParams,
} from "./handoff";

describe("buildPlanHandoffHref", () => {
  it("links to /admin/plans with the normalised email and ticket reference", () => {
    expect(
      buildPlanHandoffHref({ email: " Ada@Example.com ", ticketRef: " vx-fa6d97 " })
    ).toBe("/admin/plans?email=ada%40example.com&ticketRef=VX-FA6D97");
  });

  it("keeps plus tags and other characters encoded for the query string", () => {
    expect(buildPlanHandoffHref({ email: "ada+plans@example.com" })).toBe(
      "/admin/plans?email=ada%2Bplans%40example.com"
    );
  });

  it("prefers a valid email over a uid", () => {
    expect(
      buildPlanHandoffHref({ email: "ada@example.com", uid: "uid-1", ticketRef: "" })
    ).toBe("/admin/plans?email=ada%40example.com");
  });

  it("falls back to the uid when the email is missing or invalid", () => {
    expect(buildPlanHandoffHref({ uid: " uid-1 ", ticketRef: "VX-ABC123" })).toBe(
      "/admin/plans?uid=uid-1&ticketRef=VX-ABC123"
    );
    expect(buildPlanHandoffHref({ email: "not-an-email", uid: "uid-1" })).toBe(
      "/admin/plans?uid=uid-1"
    );
    expect(buildPlanHandoffHref({ email: "bad", uid: "bad/uid", ticketRef: "VX-ABC123" })).toBe(
      "/admin/plans?ticketRef=VX-ABC123"
    );
  });

  it("drops invalid parts and may return the bare path", () => {
    expect(buildPlanHandoffHref({ ticketRef: "nope" })).toBe(PLAN_HANDOFF_PATH);
    expect(buildPlanHandoffHref({})).toBe("/admin/plans");
    expect(PLAN_HANDOFF_PATH).toBe("/admin/plans");
  });

  it("round-trips through readPlanHandoffParams for emails, uids and refs", () => {
    const emailHref = buildPlanHandoffHref({
      email: "ada+plans@example.com",
      ticketRef: "VX-ABC123",
    });
    expect(readPlanHandoffParams(emailHref.slice(emailHref.indexOf("?") + 1))).toEqual({
      identifier: "ada+plans@example.com",
      ticketRef: "VX-ABC123",
      hasIdentifier: true,
      hasTicketRef: true,
    });

    const uidHref = buildPlanHandoffHref({ uid: "user-1", ticketRef: "vx-000001" });
    expect(readPlanHandoffParams(uidHref.slice(uidHref.indexOf("?") + 1))).toEqual({
      identifier: "user-1",
      ticketRef: "VX-000001",
      hasIdentifier: true,
      hasTicketRef: true,
    });
  });
});

describe("readPlanHandoffParams", () => {
  it("reads email and ticketRef from a query string with or without ?", () => {
    const expected = {
      identifier: "ada@example.com",
      ticketRef: "VX-ABC123",
      hasIdentifier: true,
      hasTicketRef: true,
    };
    expect(
      readPlanHandoffParams("?email=Ada%40Example.com&ticketRef=vx-abc123")
    ).toEqual(expected);
    expect(
      readPlanHandoffParams("email=Ada%40Example.com&ticketRef=vx-abc123")
    ).toEqual(expected);
  });

  it("accepts a URLSearchParams-like object", () => {
    expect(
      readPlanHandoffParams(new URLSearchParams("uid=user-1&ticketRef=VX-ABC123"))
    ).toEqual({
      identifier: "user-1",
      ticketRef: "VX-ABC123",
      hasIdentifier: true,
      hasTicketRef: true,
    });
  });

  it("supports a generic identifier (email when it contains @, otherwise uid)", () => {
    expect(readPlanHandoffParams("?identifier=Ada%40Example.com")).toMatchObject({
      identifier: "ada@example.com",
      hasIdentifier: true,
    });
    expect(readPlanHandoffParams("?identifier=user-2")).toMatchObject({
      identifier: "user-2",
      hasIdentifier: true,
    });
  });

  it("prefers email over uid and ignores malformed values", () => {
    expect(
      readPlanHandoffParams("?email=ada%40example.com&uid=user-1&identifier=user-2")
    ).toMatchObject({ identifier: "ada@example.com" });

    expect(
      readPlanHandoffParams("?email=not-an-email&uid=user-1&ticketRef=bad")
    ).toEqual({
      identifier: "user-1",
      ticketRef: "",
      hasIdentifier: true,
      hasTicketRef: false,
    });

    expect(readPlanHandoffParams("?email=bad&uid=bad%2Fuid&identifier=x%2Fy&ticketRef=VX-12")).toEqual(
      {
        identifier: "",
        ticketRef: "",
        hasIdentifier: false,
        hasTicketRef: false,
      }
    );

    expect(readPlanHandoffParams("")).toEqual({
      identifier: "",
      ticketRef: "",
      hasIdentifier: false,
      hasTicketRef: false,
    });
  });
});
