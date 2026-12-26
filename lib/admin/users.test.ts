import { describe, expect, it } from "vitest";
import { resolveUidByEmail } from "./users";

function authWithLookup(getUserByEmail: (email: string) => Promise<{ uid: string }>) {
  return { getUserByEmail };
}

describe("resolveUidByEmail", () => {
  it("normalises the email and resolves its Firebase uid", async () => {
    const seen: string[] = [];
    const result = await resolveUidByEmail("  Owner@Example.COM ", {
      auth: authWithLookup(async (email) => {
        seen.push(email);
        return { uid: " uid-123 " };
      }),
    });

    expect(seen).toEqual(["owner@example.com"]);
    expect(result).toEqual({ ok: true, uid: "uid-123" });
  });

  it("rejects malformed or missing emails without touching Firebase", async () => {
    const auth = authWithLookup(async () => {
      throw new Error("should not be called");
    });
    for (const email of [
      "",
      "   ",
      "not-an-email",
      "a@b",
      "x".repeat(250) + "@example.com",
    ]) {
      const result = await resolveUidByEmail(email, { auth });
      expect(result).toMatchObject({ ok: false, status: 400, code: "invalid_email" });
    }
  });

  it("returns 503 when the Firebase Admin Auth client is unavailable", async () => {
    const result = await resolveUidByEmail("user@example.com", { auth: null });
    expect(result).toMatchObject({ ok: false, status: 503, code: "auth_unavailable" });
  });

  it("maps auth/user-not-found to 404 and auth/invalid-email to 400", async () => {
    const notFound = await resolveUidByEmail("missing@example.com", {
      auth: authWithLookup(async () => {
        throw Object.assign(new Error("not found"), { code: "auth/user-not-found" });
      }),
    });
    expect(notFound).toMatchObject({ ok: false, status: 404, code: "user_not_found" });

    const invalid = await resolveUidByEmail("user@example.com", {
      auth: authWithLookup(async () => {
        throw Object.assign(new Error("bad email"), { code: "auth/invalid-email" });
      }),
    });
    expect(invalid).toMatchObject({ ok: false, status: 400, code: "invalid_email" });
  });

  it("returns a generic 503 for unexpected lookup failures or empty uids", async () => {
    const failed = await resolveUidByEmail("user@example.com", {
      auth: authWithLookup(async () => {
        throw new Error("network down: internal detail");
      }),
    });
    expect(failed).toMatchObject({ ok: false, status: 503, code: "auth_lookup_failed" });
    if (!failed.ok) expect(failed.error).not.toContain("network down");

    const empty = await resolveUidByEmail("user@example.com", {
      auth: authWithLookup(async () => ({ uid: "   " })),
    });
    expect(empty).toMatchObject({ ok: false, status: 503, code: "auth_lookup_failed" });
  });
});
