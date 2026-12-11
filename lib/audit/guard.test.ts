import { describe, expect, it } from "vitest";
import {
  assertPublicHttpUrl,
  clientKeyFromHeaders,
  isBlockedHostname,
  isPrivateAddress,
  parsePublicUrl,
  rateLimit,
} from "./guard";

describe("assertPublicHttpUrl", () => {
  it("normalises a bare hostname to https", async () => {
    await expect(assertPublicHttpUrl("example.com")).resolves.toBe("https://example.com/");
  });

  it("rejects localhost, private ranges and cloud metadata", async () => {
    const blocked = [
      "http://localhost",
      "http://foo.localhost",
      "http://127.0.0.1",
      "http://127.1",
      "http://2130706433",
      "http://0x7f.0.0.1",
      "http://0177.0.0.1",
      "http://10.1.2.3",
      "http://172.16.0.9",
      "http://192.168.1.4",
      "http://169.254.169.254/latest/meta-data",
      "http://100.64.0.1",
      "http://192.0.0.1",
      "http://198.18.0.1",
      "http://198.51.100.1",
      "http://203.0.113.1",
      "http://224.0.0.1",
      "http://255.255.255.255",
      "http://[::1]",
      "http://[::]",
      "http://[::ffff:127.0.0.1]",
      "http://[::ffff:7f00:1]",
      "http://[::7f00:1]",
      "http://[::ffff:0:7f00:1]",
      "http://[::ffff:0:0:7f00:1]",
      "http://[2001::1]",
      "http://[fe80::1]",
      "http://[fd00::1]",
      "http://[2002:7f00:1::]",
      "http://[64:ff9b::7f00:1]",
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

  it("rejects non-standard ports to stop port scanning", () => {
    expect(() => parsePublicUrl("http://example.com:22")).toThrow(/port/i);
    expect(() => parsePublicUrl("http://example.com:6379")).toThrow(/port/i);
    expect(() => parsePublicUrl("https://example.com:8443")).toThrow(/port/i);
    expect(() => parsePublicUrl("http://example.com:80")).not.toThrow();
    expect(() => parsePublicUrl("https://example.com:443")).not.toThrow();
  });

  it("rejects an empty or oversized target", async () => {
    await expect(assertPublicHttpUrl("   ")).rejects.toThrow(/URL/i);
    await expect(assertPublicHttpUrl(`https://example.com/${"a".repeat(3000)}`)).rejects.toThrow(
      /long/i
    );
  });
});

describe("isPrivateAddress", () => {
  it("classifies private and public ranges correctly", () => {
    const privateAddresses = [
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "198.18.0.1",
      "::1",
      "::7f00:1",
      "::ffff:10.0.0.1",
      "::ffff:a00:1",
      "::ffff:0:a00:1",
      "::ffff:0:0:a00:1",
      "2001::1",
      "fe80::1",
      "fc00::1",
      "ff02::1",
      "2002:c0a8:0101::1",
      "64:ff9b::a00:1",
    ];
    for (const address of privateAddresses) {
      expect(isPrivateAddress(address), address).toBe(true);
    }

    const publicAddresses = [
      "1.1.1.1",
      "8.8.8.8",
      "93.184.216.34",
      "2606:4700:4700::1111",
      "2001:4860:4860::8888",
    ];
    for (const address of publicAddresses) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe("isBlockedHostname", () => {
  it("blocks local and metadata suffixes", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("api.localhost")).toBe(true);
    expect(isBlockedHostname("printer.local")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedHostname("example.com")).toBe(false);
  });
});

describe("clientKeyFromHeaders", () => {
  const headers = (values: Record<string, string>) => new Headers(values);

  it("ignores spoofable cf-connecting-ip and non-IP values", () => {
    const h = headers({
      "cf-connecting-ip": "1.2.3.4",
      "x-forwarded-for": "definitely-not-an-ip",
    });
    expect(clientKeyFromHeaders(h, { vercel: false })).toBe("unknown");
  });

  it("uses the edge-set header on Vercel", () => {
    const h = headers({
      "x-vercel-forwarded-for": "8.8.8.8",
      "x-real-ip": "10.0.0.1",
      "cf-connecting-ip": "1.1.1.1",
    });
    expect(clientKeyFromHeaders(h, { vercel: true })).toBe("8.8.8.8");
  });

  it("prefers the right-most forwarded hop even when a client sends a fake one", () => {
    const h = headers({
      "x-forwarded-for": "1.2.3.4, 8.8.8.8",
      "x-vercel-forwarded-for": "6.6.6.6",
    });
    expect(clientKeyFromHeaders(h, { vercel: true })).toBe("8.8.8.8");
  });

  it("does not trust the left-most forwarded hop", () => {
    const h = headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.7" });
    expect(clientKeyFromHeaders(h, { vercel: false })).toBe("10.0.0.7");
  });

  it("normalises an IPv4 address with a port", () => {
    const h = headers({ "x-real-ip": "8.8.4.4:5555" });
    expect(clientKeyFromHeaders(h, { vercel: false })).toBe("8.8.4.4");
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
