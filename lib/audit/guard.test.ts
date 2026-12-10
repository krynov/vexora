import { describe, expect, it } from "vitest";
import { assertPublicHttpUrl, rateLimit } from "./guard";

describe("assertPublicHttpUrl", () => {
  it("normalises a bare hostname to https", async () => {
    await expect(assertPublicHttpUrl("example.com")).resolves.toBe("https://example.com/");
  });

  it("rejects localhost, private ranges and cloud metadata", async () => {
    const blocked = [
      "http://localhost",
      "http://127.0.0.1",
      "http://10.1.2.3",
      "http://172.16.0.9",
      "http://192.168.1.4",
      "http://169.254.169.254",
      "http://[::1]",
      "http://metadata.google.internal",
    ];

    for (const input of blocked) {
      await expect(assertPublicHttpUrl(input), input).rejects.toThrow();
    }
  });

  it("rejects non-http protocols and embedded credentials", async () => {
    await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toThrow(/http/i);
    await expect(assertPublicHttpUrl("ftp://example.com")).rejects.toThrow(/http/i);
    await expect(assertPublicHttpUrl("https://user:pass@example.com")).rejects.toThrow(
      /credentials/i
    );
  });

  it("rejects an empty target", async () => {
    await expect(assertPublicHttpUrl("   ")).rejects.toThrow(/URL/i);
  });
});

describe("rateLimit (in-memory fallback)", () => {
  it("allows the limit and blocks the next request", async () => {
    const key = `test:${Date.now()}:${Math.random()}`;

    const first = await rateLimit(key, 2, 60_000);
    const second = await rateLimit(key, 2, 60_000);
    const third = await rateLimit(key, 2, 60_000);

    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    expect(third.allowed).toBe(false);
    expect(third.retryAfter).toBeGreaterThan(0);
  });
});
