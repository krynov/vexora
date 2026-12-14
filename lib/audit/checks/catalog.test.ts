import { describe, expect, it } from "vitest";
import * as cheerio from "cheerio";
import {
  CATEGORY_COUNT,
  CHECKS_PER_CATEGORY,
  CHECK_CATALOG,
  evaluateCategories,
} from "./index";
import type { Signals } from "./shared";

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="A realistic page used to exercise every audit check without touching the network." />
  <meta name="theme-color" content="#0a0e14" />
  <meta property="og:title" content="Vexora fixture" />
  <meta property="og:description" content="Fixture description" />
  <meta property="og:image" content="https://example.com/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <title>Vexora audit fixture</title>
  <link rel="canonical" href="https://example.com/" />
  <link rel="icon" href="/favicon.svg" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Example"}</script>
</head>
<body>
  <header><nav><a href="/about">About</a></nav></header>
  <main>
    <h1>Fixture page</h1>
    <h2>Details</h2>
    <img src="/hero.webp" alt="Hero" width="1200" height="630" loading="lazy" decoding="async" />
    <img src="/logo.svg" alt="" width="64" height="64" />
    <a href="https://example.com/privacy">Privacy policy</a>
    <a href="https://example.com/terms">Terms</a>
    <a href="https://example.com/contact">Contact</a>
    <form><label for="email">Email</label><input id="email" type="email" /></form>
  </main>
  <footer>© 2026 Example</footer>
</body>
</html>`;

function fixture(overrides: Partial<Signals> = {}): Signals {
  const $ = cheerio.load(HTML);
  return {
    requestedUrl: "https://example.com/",
    finalUrl: "https://example.com/",
    origin: "https://example.com",
    hostname: "example.com",
    isHttps: true,
    status: 200,
    html: HTML,
    text: $("body").text().replace(/\s+/g, " ").trim(),
    $,
    headers: new Headers({
      "content-type": "text/html; charset=utf-8",
      "content-encoding": "br",
      "cache-control": "public, max-age=600, s-maxage=3600",
      etag: '"abc"',
      "last-modified": "Wed, 01 Jan 2026 00:00:00 GMT",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy": "camera=()",
      "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
      "set-cookie": "session=abc; Secure; HttpOnly; SameSite=Lax",
    }),
    responseTimeMs: 120,
    htmlBytes: Buffer.byteLength(HTML, "utf8"),
    robots: "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n",
    sitemapOk: true,
    adsTxt: null,
    securityTxt: "Contact: mailto:security@example.com\nExpires: 2030-01-01T00:00:00Z\n",
    llmsTxtOk: true,
    llmsFullOk: false,
    aiTxtOk: false,
    manifest: {
      ok: true,
      name: "Example",
      shortName: "Ex",
      startUrl: "/",
      display: "standalone",
      iconCount: 2,
      has192: true,
      has512: true,
      themeColor: "#0a0e14",
      backgroundColor: "#ffffff",
    },
    dns: {
      zone: "example.com",
      emailDomain: "example.com",
      resolvable: true,
      a: ["93.184.216.34", "93.184.216.35"],
      aaaa: ["2606:2800:220:1:248:1893:25c8:1946"],
      apexResolves: true,
      mx: [
        { exchange: "mx1.example.com", priority: 10 },
        { exchange: "mx2.example.com", priority: 20 },
      ],
      ns: ["ns1.example.com", "ns2.example.com"],
      soa: true,
      wwwResolves: true,
      txt: ["v=spf1 include:_spf.example.com -all", "google-site-verification=abc"],
      caa: [{ issue: "letsencrypt.org", iodef: "mailto:security@example.com" }],
      spf: "v=spf1 include:_spf.example.com -all",
      dmarc: "v=DMARC1; p=reject; rua=mailto:dmarc@example.com; pct=100; sp=reject",
      dmarcPolicy: "reject",
      dmarcRua: true,
      dmarcPct: "100",
      spfAll: "-all",
      spfIncludes: 1,
      spfLookups: 2,
      dkim: {
        default: "v=DKIM1; p=abc",
        google: "v=DKIM1; p=abc",
        selector1: undefined,
        selector2: undefined,
      },
      mtaSts: "v=STSv1; id=1",
      tlsRpt: "v=TLSRPTv1; rua=mailto:tls@example.com",
      bimi: undefined,
    },
    tls: {
      ok: true,
      validTo: "Dec 31 23:59:59 2026 GMT",
      validFrom: "Jan  1 00:00:00 2026 GMT",
      issuer: "Let's Encrypt",
      subject: "example.com",
      sans: ["example.com", "www.example.com"],
      protocol: "TLSv1.3",
      cipher: "TLS_AES_256_GCM_SHA384",
      chainLength: 2,
      selfSigned: false,
      serial: "ABC123",
    },
    httpToHttps: true,
    allowMethods: "GET, HEAD, OPTIONS",
    notFoundStatus: 404,
    links: [
      {
        href: "https://example.com/about",
        internal: true,
        external: false,
        ok: true,
        status: 200,
        blocked: false,
      },
    ],
    cookies: ["session=abc; Secure; HttpOnly; SameSite=Lax"],
    ...overrides,
  };
}

describe("check catalog", () => {
  it("contains exactly 20 categories with 20 checks each", () => {
    expect(CHECK_CATALOG).toHaveLength(CATEGORY_COUNT);
    expect(CATEGORY_COUNT).toBe(20);
    expect(CHECKS_PER_CATEGORY).toBe(20);
    for (const category of CHECK_CATALOG) {
      expect(category.checks, category.title).toHaveLength(20);
    }
  });

  it("uses unique category ids and unique labels within each category", () => {
    const ids = CHECK_CATALOG.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const category of CHECK_CATALOG) {
      const labels = category.checks.map((check) => check.label);
      expect(new Set(labels).size, category.title).toBe(labels.length);
    }
  });

  it("runs every check against a real fixture without throwing", () => {
    const categories = evaluateCategories(fixture());
    expect(categories).toHaveLength(20);
    for (const category of categories) {
      expect(category.items, category.title).toHaveLength(20);
      for (const item of category.items) {
        expect(["pass", "warn", "fail", "skipped"]).toContain(item.status);
        expect(item.detail.length).toBeGreaterThan(0);
      }
      expect(category.score).toBeGreaterThanOrEqual(-1);
      expect(category.total).toBe(
        category.items.filter((item) => item.status !== "skipped").length
      );
    }
  });

  it("produces the expected verdicts for a healthy fixture", () => {
    const categories = evaluateCategories(fixture());
    const status = (categoryId: string, label: string) => {
      const category = categories.find((entry) => entry.id === categoryId);
      const item = category?.items.find((entry) => entry.label === label);
      return item?.status;
    };

    expect(status("seo", "Title tag")).toBe("pass");
    expect(status("seo", "H1 heading")).toBe("pass");
    expect(status("seo", "robots.txt")).toBe("pass");
    expect(status("security-headers", "Content-Security-Policy")).toBe("pass");
    expect(status("security-headers", "Strict-Transport-Security (HSTS)")).toBe("pass");
    expect(status("tls", "Certificate trusted")).toBe("pass");
    expect(status("tls", "TLS protocol version")).toBe("pass");
    expect(status("email-auth", "SPF record")).toBe("pass");
    expect(status("email-auth", "DMARC policy")).toBe("pass");
    expect(status("dns-security", "A record")).toBe("pass");
    expect(status("server-hardening", "404 handling")).toBe("pass");
    expect(status("mobile", "Viewport meta")).toBe("pass");
    expect(status("privacy", "Secure flag")).toBe("pass");
    expect(status("caching", "Cache-Control")).toBe("pass");
    expect(status("image-optimization", "Width/height attributes")).toBe("pass");
  });

  it("degrades gracefully when the fixture is a bare HTTP page", () => {
    const bare = fixture({
      isHttps: false,
      tls: null,
      httpToHttps: false,
      html: "<html><body>hello</body></html>",
      headers: new Headers(),
      robots: null,
      sitemapOk: false,
      securityTxt: null,
      manifest: null,
      cookies: [],
      links: [],
      notFoundStatus: 0,
      dns: {
        zone: "example.com",
        emailDomain: "example.com",
        resolvable: false,
        a: [],
        aaaa: [],
        apexResolves: false,
        mx: [],
        ns: [],
        soa: false,
        wwwResolves: false,
        txt: [],
        caa: [],
        spfIncludes: 0,
        spfLookups: 0,
        dkim: {},
      },
    });
    const categories = evaluateCategories(bare);
    expect(categories).toHaveLength(20);
    for (const category of categories) {
      expect(category.items).toHaveLength(20);
    }
  });
});
