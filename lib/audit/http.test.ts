import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { readCapped, resolveRedirectTarget, safeFetch } from "./http";
import { BlockedUrlError } from "./guard";

describe("readCapped", () => {
  it("returns the whole body when it fits", async () => {
    const result = await readCapped(
      Readable.from([Buffer.from("hello "), Buffer.from("world")]),
      1024
    );
    expect(result).toEqual({ text: "hello world", truncated: false });
  });

  it("stops at the cap and reports truncation", async () => {
    let stopped = false;
    const result = await readCapped(Readable.from([Buffer.from("abcdefghij")]), 4, () => {
      stopped = true;
    });

    expect(result.text).toBe("abcd");
    expect(result.truncated).toBe(true);
    expect(stopped).toBe(true);
  });
});

describe("resolveRedirectTarget", () => {
  it("resolves relative redirects against the current URL", () => {
    expect(resolveRedirectTarget("https://example.com/a", "/b")).toBe("https://example.com/b");
  });

  it("blocks redirects into loopback, private, metadata and non-web schemes", () => {
    const dangerous = [
      "http://127.0.0.1/admin",
      "http://169.254.169.254/latest/meta-data",
      "//169.254.169.254/latest/meta-data",
      "http://10.0.0.1/",
      "http://192.168.1.1/",
      "http://[::1]/",
      "http://[::ffff:7f00:1]/",
      "http://user:pass@169.254.169.254/",
      "file:///etc/passwd",
      "http://example.com:22/",
    ];

    for (const location of dangerous) {
      expect(() => resolveRedirectTarget("https://example.com/", location), location).toThrow();
    }
  });
});

describe("safeFetch (SSRF guard)", () => {
  it("rejects private and metadata targets before connecting", async () => {
    await expect(safeFetch("http://169.254.169.254/latest/meta-data")).rejects.toBeInstanceOf(
      BlockedUrlError
    );
    await expect(safeFetch("http://127.0.0.1")).rejects.toBeInstanceOf(BlockedUrlError);
    await expect(safeFetch("http://[::ffff:7f00:1]")).rejects.toBeInstanceOf(BlockedUrlError);
  });

  it("rejects non-standard ports and schemes before connecting", async () => {
    await expect(safeFetch("http://example.com:22")).rejects.toThrow(/port/i);
    await expect(safeFetch("file:///etc/passwd")).rejects.toThrow(/http/i);
  });
});
