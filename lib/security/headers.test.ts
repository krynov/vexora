import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

async function responseHeaders(): Promise<Map<string, string>> {
  const groups = (await nextConfig.headers?.()) ?? [];
  const map = new Map<string, string>();
  for (const group of groups) {
    for (const header of group.headers) {
      map.set(header.key.toLowerCase(), header.value);
    }
  }
  return map;
}

describe("security headers", () => {
  it("sets every header on every route", async () => {
    const groups = (await nextConfig.headers?.()) ?? [];
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group.source).toBe("/:path*");
    }
  });

  it("denies framing and enforces a strict CSP", async () => {
    const headers = await responseHeaders();
    const csp = headers.get("content-security-policy") ?? "";

    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'self'");
  });

  it("sets MIME, referrer, permissions and cross-origin controls", async () => {
    const headers = await responseHeaders();
    const permissions = headers.get("permissions-policy") ?? "";

    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("cross-origin-resource-policy")).toBe("same-origin");
    expect(headers.get("x-permitted-cross-domain-policies")).toBe("none");
    expect(permissions).toContain("camera=()");
    expect(permissions).toContain("microphone=()");
    expect(permissions).toContain("geolocation=()");
    expect(permissions).toContain("payment=()");
  });

  it("enables HSTS", async () => {
    const headers = await responseHeaders();
    expect(headers.get("strict-transport-security")).toContain("max-age=63072000");
  });

  it("keeps auth popups working with COOP same-origin-allow-popups", async () => {
    const headers = await responseHeaders();
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin-allow-popups");
  });

  it("allows the Turnstile script and frame origins", async () => {
    const csp = (await responseHeaders()).get("content-security-policy") ?? "";
    const directives = Object.fromEntries(
      csp.split(";").map((part) => {
        const [name, ...values] = part.trim().split(/\s+/);
        return [name, values];
      })
    );
    for (const directive of ["script-src", "connect-src", "frame-src"]) {
      expect(directives[directive]).toContain("https://challenges.cloudflare.com");
    }
  });
});
