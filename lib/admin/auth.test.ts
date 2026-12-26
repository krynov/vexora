import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  adminSessionCookieOptions,
  createAdminSession,
  createAdminSessionToken,
  readAdminApiKey,
  readCookieValue,
  verifyAdminBearer,
  verifyAdminKey,
  verifyAdminRequest,
  verifyAdminSessionToken,
} from "./auth";

const KEY = "test-admin-key";
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

function request(headers: Record<string, string> = {}): Request {
  return new Request("https://vexora.test/api/admin/plans", { headers });
}

describe("admin key verification", () => {
  it("reads ADMIN_API_KEY trimmed and treats blank as absent", () => {
    expect(readAdminApiKey({ ADMIN_API_KEY: "  abc  " })).toBe("abc");
    expect(readAdminApiKey({ ADMIN_API_KEY: "   " })).toBe("");
    expect(readAdminApiKey({})).toBe("");
  });

  it("accepts only the exact configured key", () => {
    expect(verifyAdminKey("secret", "secret")).toBe(true);
    expect(verifyAdminKey(" secret ", "secret")).toBe(true);
    expect(verifyAdminKey("secret-extra", "secret")).toBe(false);
    expect(verifyAdminKey("", "secret")).toBe(false);
    expect(verifyAdminKey(null, "secret")).toBe(false);
    expect(verifyAdminKey("secret", "")).toBe(false);
  });

  it("checks Authorization: Bearer headers", () => {
    expect(verifyAdminBearer("Bearer secret", "secret")).toBe(true);
    expect(verifyAdminBearer("bearer   secret  ", "secret")).toBe(true);
    expect(verifyAdminBearer("Bearer wrong", "secret")).toBe(false);
    expect(verifyAdminBearer("Basic secret", "secret")).toBe(false);
    expect(verifyAdminBearer("secret", "secret")).toBe(false);
    expect(verifyAdminBearer(null, "secret")).toBe(false);
    expect(verifyAdminBearer("Bearer secret", "")).toBe(false);
  });
});

describe("admin session tokens", () => {
  it("mints a signed token that verifies and expires after the TTL", () => {
    const session = createAdminSession(KEY, { now: NOW, nonce: "abcdefghijklmnopqrstuv" });

    expect(session.expiresAt).toBe(NOW + ADMIN_SESSION_TTL_SECONDS * 1_000);
    expect(session.token).not.toContain(KEY);
    expect(session.token.split(".")[0]).toBe("v1");
    expect(verifyAdminSessionToken(session.token, KEY, NOW)).toEqual({
      valid: true,
      expiresAt: session.expiresAt,
    });
    expect(
      verifyAdminSessionToken(session.token, KEY, session.expiresAt - 1).valid
    ).toBe(true);
    expect(verifyAdminSessionToken(session.token, KEY, session.expiresAt).valid).toBe(
      false
    );
  });

  it("rejects tokens signed with a different key or tampered payloads", () => {
    const token = createAdminSessionToken(KEY, { now: NOW });

    expect(verifyAdminSessionToken(token, "other-key", NOW).valid).toBe(false);

    const [version, expiry, nonce, signature] = token.split(".");
    const extendedExpiry = String(Number(expiry) + 60_000);
    expect(
      verifyAdminSessionToken(
        [version, extendedExpiry, nonce, signature].join("."),
        KEY,
        NOW
      ).valid
    ).toBe(false);
    expect(
      verifyAdminSessionToken([version, expiry, nonce, "x" + signature].join("."), KEY, NOW)
        .valid
    ).toBe(false);
    expect(
      verifyAdminSessionToken(["v2", expiry, nonce, signature].join("."), KEY, NOW).valid
    ).toBe(false);
    expect(verifyAdminSessionToken("not-a-token", KEY, NOW).valid).toBe(false);
    expect(verifyAdminSessionToken("", KEY, NOW).valid).toBe(false);
    expect(verifyAdminSessionToken(token, "", NOW).valid).toBe(false);
    expect(verifyAdminSessionToken(null, KEY, NOW).valid).toBe(false);
  });

  it("rejects tokens whose claimed expiry exceeds the maximum lifetime", () => {
    const forged = `v1.${NOW + ADMIN_SESSION_TTL_SECONDS * 2 * 1_000}.abcdefghijklmnopqrstuv.sig`;
    expect(verifyAdminSessionToken(forged, KEY, NOW).valid).toBe(false);
  });

  it("requires a configured key to mint a session", () => {
    expect(() => createAdminSession("", { now: NOW })).toThrow(/ADMIN_API_KEY/);
  });
});

describe("admin session cookies", () => {
  it("reads one named cookie from a Cookie header", () => {
    const header = `theme=dark; ${ADMIN_SESSION_COOKIE}=token%2Evalue; other=1`;
    expect(readCookieValue(header, ADMIN_SESSION_COOKIE)).toBe("token.value");
    expect(readCookieValue(header, "missing")).toBeNull();
    expect(readCookieValue(null, ADMIN_SESSION_COOKIE)).toBeNull();
    expect(readCookieValue("no-separator", ADMIN_SESSION_COOKIE)).toBeNull();
  });

  it("uses HttpOnly, SameSite=Lax, path=/ and Secure in production", () => {
    expect(adminSessionCookieOptions({ secure: false })).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });

    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(adminSessionCookieOptions().secure).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }

    expect(adminSessionCookieOptions({ maxAge: 0 }).maxAge).toBe(0);
  });
});

describe("verifyAdminRequest", () => {
  const originalKey = process.env.ADMIN_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = originalKey;
  });

  it("returns 503 when ADMIN_API_KEY is missing", () => {
    delete process.env.ADMIN_API_KEY;
    expect(verifyAdminRequest(request())).toMatchObject({
      ok: false,
      status: 503,
      code: "admin_not_configured",
    });
  });

  it("returns 401 without a valid credential", () => {
    process.env.ADMIN_API_KEY = KEY;
    expect(verifyAdminRequest(request())).toMatchObject({
      ok: false,
      status: 401,
      code: "unauthorized",
    });
    expect(
      verifyAdminRequest(request({ authorization: "Bearer wrong" }))
    ).toMatchObject({ ok: false, status: 401 });
    expect(
      verifyAdminRequest(request({ cookie: `${ADMIN_SESSION_COOKIE}=bad` }))
    ).toMatchObject({ ok: false, status: 401 });
  });

  it("accepts Bearer, x-admin-key and a valid session cookie", () => {
    process.env.ADMIN_API_KEY = KEY;
    const token = createAdminSessionToken(KEY, { now: NOW });

    expect(
      verifyAdminRequest(request({ authorization: `Bearer ${KEY}` }))
    ).toEqual({ ok: true, method: "bearer" });
    expect(verifyAdminRequest(request({ "x-admin-key": KEY }))).toEqual({
      ok: true,
      method: "x-admin-key",
    });
    expect(
      verifyAdminRequest(
        request({ cookie: `a=b; ${ADMIN_SESSION_COOKIE}=${token}` }),
        { now: NOW }
      )
    ).toEqual({
      ok: true,
      method: "session",
      expiresAt: NOW + ADMIN_SESSION_TTL_SECONDS * 1_000,
    });
  });

  it("rejects an expired session cookie", () => {
    process.env.ADMIN_API_KEY = KEY;
    const token = createAdminSessionToken(KEY, { now: NOW });
    expect(
      verifyAdminRequest(
        request({ cookie: `${ADMIN_SESSION_COOKIE}=${token}` }),
        { now: NOW + ADMIN_SESSION_TTL_SECONDS * 1_000 }
      )
    ).toMatchObject({ ok: false, status: 401 });
  });
});
