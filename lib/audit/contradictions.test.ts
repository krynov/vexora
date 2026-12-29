import { describe, expect, it } from "vitest";
import { detectContradictions } from "./contradictions";
import type { Signals } from "./checks/shared";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const GOOD_HSTS = "max-age=31536000; includeSubDomains; preload";
const GOOD_CSP = "default-src 'self'; script-src 'self'; frame-ancestors 'none'";

function signals(
  headers: Record<string, string> = {},
  overrides: Partial<Signals> = {}
): Signals {
  return {
    requestedUrl: "https://example.com/",
    finalUrl: "https://example.com/",
    hostname: "example.com",
    isHttps: true,
    headers: new Headers(headers),
    redirects: [],
    httpToHttps: true,
    tls: { ok: true, protocol: "TLSv1.3" },
    ...overrides,
  } as Signals;
}

function ids(headers: Record<string, string>, overrides: Partial<Signals> = {}): string[] {
  return detectContradictions(signals(headers, overrides), NOW).map((finding) => finding.id);
}

describe("HTTP / TLS / caching contradiction detector", () => {
  it("returns nothing for a coherent header set", () => {
    const findings = detectContradictions(
      signals(
        {
          "cache-control": "public, max-age=600, s-maxage=3600",
          "strict-transport-security": GOOD_HSTS,
          "content-security-policy": GOOD_CSP,
        },
        {
          httpProbeStatus: 301,
          tls: { ok: true, protocol: "TLSv1.3" },
        }
      ),
      NOW
    );
    expect(findings).toEqual([]);
  });

  describe("caching directives", () => {
    it("flags no-store paired with public / max-age / s-maxage / immutable", () => {
      const findings = detectContradictions(
        signals({
          "cache-control": "no-store, public, max-age=3600, s-maxage=600, immutable",
        }),
        NOW
      );
      const finding = findings.find((item) => item.id === "cache:no-store-with-reuse");
      expect(finding).toBeDefined();
      expect(finding?.kind).toBe("caching");
      expect(finding?.severity).toBe("fail");
      expect(finding?.detail).toContain("public");
      expect(finding?.detail).toContain("max-age=3600");
      expect(finding?.detail).toContain("s-maxage=600");
      expect(finding?.detail).toContain("immutable");
      expect(finding?.evidence[0]).toContain("Cache-Control");
    });

    it("does not flag no-store on its own or with max-age=0", () => {
      expect(ids({ "cache-control": "no-store" })).not.toContain("cache:no-store-with-reuse");
      expect(ids({ "cache-control": "no-store, max-age=0" })).not.toContain(
        "cache:no-store-with-reuse"
      );
    });

    it("flags no-cache combined with immutable", () => {
      expect(ids({ "cache-control": "no-cache, immutable" })).toContain("cache:no-cache-immutable");
    });

    it("flags private combined with public or s-maxage", () => {
      expect(ids({ "cache-control": "private, public, max-age=60" })).toContain(
        "cache:private-and-public"
      );
      expect(ids({ "cache-control": "private, max-age=60, s-maxage=300" })).toContain(
        "cache:private-with-s-maxage"
      );
    });

    it("flags max-age=0 alongside immutable", () => {
      expect(ids({ "cache-control": "max-age=0, immutable" })).toContain(
        "cache:max-age-zero-immutable"
      );
    });

    it("flags Pragma: no-cache contradicting a cacheable Cache-Control", () => {
      expect(
        ids({ pragma: "no-cache", "cache-control": "public, max-age=600" })
      ).toContain("cache:pragma-conflict");
      // A matching Cache-Control: no-cache is not a contradiction.
      expect(
        ids({ pragma: "no-cache", "cache-control": "no-cache" })
      ).not.toContain("cache:pragma-conflict");
    });

    it("flags a future Expires while Cache-Control forbids storage", () => {
      const future = new Date(NOW + 86_400_000).toUTCString();
      const past = new Date(NOW - 86_400_000).toUTCString();
      expect(
        ids({ "cache-control": "no-store", expires: future })
      ).toContain("cache:expires-conflict");
      expect(
        ids({ "cache-control": "no-store", expires: past })
      ).not.toContain("cache:expires-conflict");
    });
  });

  describe("HSTS / CSP pairings", () => {
    it("flags CSP without HSTS and HSTS without CSP", () => {
      expect(ids({ "content-security-policy": GOOD_CSP })).toContain(
        "hsts_csp:csp-without-hsts"
      );
      expect(ids({ "strict-transport-security": GOOD_HSTS })).toContain(
        "hsts_csp:hsts-without-csp"
      );
    });

    it("flags short HSTS max-age and missing includeSubDomains alongside a CSP", () => {
      const short = ids({
        "strict-transport-security": "max-age=3600",
        "content-security-policy": GOOD_CSP,
      });
      expect(short).toContain("hsts_csp:short-hsts-with-csp");
      expect(short).toContain("hsts_csp:hsts-missing-include-subdomains");

      const missingMaxAge = ids({
        "strict-transport-security": "includeSubDomains",
        "content-security-policy": GOOD_CSP,
      });
      expect(missingMaxAge).toContain("hsts_csp:short-hsts-with-csp");
    });

    it("flags CSP unsafe-inline only when no nonce, hash or strict-dynamic is present", () => {
      const weakCsp = "default-src 'self'; script-src 'self' 'unsafe-inline'";
      const weak = detectContradictions(
        signals({
          "strict-transport-security": GOOD_HSTS,
          "content-security-policy": weakCsp,
        }),
        NOW
      );
      const finding = weak.find((item) => item.id === "hsts_csp:csp-unsafe-inline");
      expect(finding?.severity).toBe("fail");
      expect(finding?.evidence.some((line) => line.includes("script-src"))).toBe(true);

      const nonceCsp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'nonce-abc123'";
      expect(
        ids({ "strict-transport-security": GOOD_HSTS, "content-security-policy": nonceCsp })
      ).not.toContain("hsts_csp:csp-unsafe-inline");

      const strictDynamicCsp =
        "default-src 'self'; script-src 'strict-dynamic' 'unsafe-inline' https:";
      expect(
        ids({
          "strict-transport-security": GOOD_HSTS,
          "content-security-policy": strictDynamicCsp,
        })
      ).not.toContain("hsts_csp:csp-unsafe-inline");
    });
  });

  describe("referrer-stripping redirects", () => {
    it("flags a cross-origin redirect that sends no-referrer or same-origin", () => {
      // Referrer-Policy is a fallback list; the last recognised policy wins.
      for (const policy of ["no-referrer", "same-origin", "strict-origin, same-origin"]) {
        const findings = detectContradictions(
          signals(
            {},
            {
              redirects: [
                {
                  url: "https://example.com/go",
                  status: 302,
                  location: "https://elsewhere.test/landing",
                  referrerPolicy: policy,
                },
              ],
            }
          ),
          NOW
        );
        const finding = findings.find((item) => item.id === "referrer_redirect:cross-origin-stripped");
        expect(finding, policy).toBeDefined();
        expect(finding?.kind).toBe("referrer_redirect");
        expect(finding?.evidence.length).toBeGreaterThanOrEqual(2);
      }
    });

    it("ignores same-origin hops and referrer-preserving policies", () => {
      const redirects = [
        {
          url: "https://example.com/go",
          status: 301,
          location: "https://example.com/next",
          referrerPolicy: "no-referrer",
        },
        {
          url: "https://example.com/next",
          status: 302,
          location: "https://elsewhere.test/landing",
          referrerPolicy: "strict-origin-when-cross-origin",
        },
        {
          url: "https://example.com/other",
          status: 307,
          location: "https://third.test/x",
        },
      ];
      expect(ids({}, { redirects })).not.toContain(
        "referrer_redirect:cross-origin-stripped"
      );
    });
  });

  describe("transport and TLS contradictions", () => {
    it("flags HSTS delivered over plain HTTP", () => {
      expect(
        ids(
          { "strict-transport-security": GOOD_HSTS },
          { isHttps: false, tls: null, finalUrl: "http://example.com/" }
        )
      ).toContain("transport:hsts-over-http");
    });

    it("flags HSTS when plain HTTP answers without redirecting to HTTPS", () => {
      const headers = {
        "strict-transport-security": GOOD_HSTS,
        "content-security-policy": GOOD_CSP,
      };
      expect(
        ids(headers, { httpProbeStatus: 200, httpToHttps: false })
      ).toContain("transport:hsts-without-http-redirect");
      expect(
        ids(headers, { httpProbeStatus: 301, httpToHttps: true })
      ).not.toContain("transport:hsts-without-http-redirect");
      expect(
        ids(headers, { httpProbeStatus: undefined, httpToHttps: false })
      ).not.toContain("transport:hsts-without-http-redirect");
    });

    it("flags HSTS on an untrusted certificate and legacy TLS with modern headers", () => {
      const untrusted = detectContradictions(
        signals(
          { "strict-transport-security": GOOD_HSTS },
          { tls: { ok: false, error: "self signed certificate" } }
        ),
        NOW
      );
      expect(untrusted.find((item) => item.id === "tls:hsts-with-untrusted-certificate")?.severity).toBe(
        "fail"
      );

      expect(
        ids(
          { "strict-transport-security": GOOD_HSTS },
          { tls: { ok: true, protocol: "TLSv1.1" } }
        )
      ).toContain("tls:legacy-protocol-with-security-headers");

      expect(
        ids(
          { "strict-transport-security": GOOD_HSTS },
          { tls: { ok: true, protocol: "TLSv1.3" } }
        )
      ).not.toContain("tls:legacy-protocol-with-security-headers");
    });
  });
});
