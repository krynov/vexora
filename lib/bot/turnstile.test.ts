import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captchaErrorBody,
  captchaErrorStatus,
  getClientIp,
  isTurnstileConfigured,
  verifyTurnstileToken,
} from "@/lib/bot/turnstile";

const originalSecret = process.env.TURNSTILE_SECRET_KEY;

afterEach(() => {
  if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
  else process.env.TURNSTILE_SECRET_KEY = originalSecret;
  vi.unstubAllGlobals();
});

describe("turnstile", () => {
  it("is inert without a secret", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;

    expect(isTurnstileConfigured()).toBe(false);
    await expect(verifyTurnstileToken(undefined)).resolves.toEqual({
      ok: true,
      skipped: true,
    });
  });

  it("rejects a missing token when configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyTurnstileToken("")).resolves.toEqual({
      ok: false,
      reason: "missing_token",
    });
    await expect(verifyTurnstileToken(undefined)).resolves.toEqual({
      ok: false,
      reason: "missing_token",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a token Cloudflare confirms", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      verifyTurnstileToken("token-123", "203.0.113.9, 10.0.0.1")
    ).resolves.toEqual({ ok: true, skipped: false });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("challenges.cloudflare.com/turnstile/v0/siteverify");

    const body = init.body as URLSearchParams;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("token-123");
    expect(body.get("remoteip")).toBe("203.0.113.9");
  });

  it("rejects a token Cloudflare declines", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
            { status: 200 }
          )
        )
    );

    await expect(verifyTurnstileToken("bad")).resolves.toEqual({
      ok: false,
      reason: "rejected",
    });
  });

  it("fails closed when Cloudflare returns an error status", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("nope", { status: 500 }))
    );

    await expect(verifyTurnstileToken("token")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("fails closed when the request itself throws", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(verifyTurnstileToken("token")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("enforces the expected action when one is supplied", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const respond = (action: string) =>
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: true, action }), { status: 200 })
        );

    vi.stubGlobal("fetch", respond("audit"));
    await expect(verifyTurnstileToken("token", null, "audit")).resolves.toEqual({
      ok: true,
      skipped: false,
    });

    vi.stubGlobal("fetch", respond("battle"));
    await expect(verifyTurnstileToken("token", null, "audit")).resolves.toEqual({
      ok: false,
      reason: "rejected",
    });
  });
});

describe("turnstile helpers", () => {
  it("reads the first forwarded client IP", () => {
    const forwarded = new Request("http://localhost/", {
      headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
    });
    expect(getClientIp(forwarded)).toBe("203.0.113.9");

    const realIp = new Request("http://localhost/", {
      headers: { "x-real-ip": "198.51.100.7" },
    });
    expect(getClientIp(realIp)).toBe("198.51.100.7");

    expect(getClientIp(new Request("http://localhost/"))).toBeNull();
  });

  it("maps failures to stable codes and statuses", () => {
    expect(captchaErrorStatus("missing_token")).toBe(400);
    expect(captchaErrorStatus("rejected")).toBe(400);
    expect(captchaErrorStatus("unavailable")).toBe(503);

    expect(captchaErrorBody("missing_token")).toMatchObject({
      code: "captcha_required",
    });
    expect(captchaErrorBody("rejected")).toMatchObject({ code: "captcha_failed" });
    expect(captchaErrorBody("unavailable")).toMatchObject({
      code: "captcha_unavailable",
    });
  });
});
