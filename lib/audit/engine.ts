import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import tls from "node:tls";
import type { AuditCategory, AuditResult, CheckItem, CheckStatus, PriorityFix } from "./types";

const USER_AGENT = "VexoraAuditBot/1.0 (+https://vexora.app/bot)";
const FETCH_TIMEOUT_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;
const MAX_LINKS_TO_CHECK = 12;

// ---------- small helpers ----------

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function scoreFrom(passed: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((passed / total) * 100) / 10;
}

function category(
  id: string,
  title: string,
  description: string,
  items: CheckItem[]
): AuditCategory {
  const passed = items.filter((i) => i.status === "pass").length;
  const total = items.filter((i) => i.status !== "skipped").length;
  return {
    id,
    title,
    description,
    score: total === 0 ? -1 : scoreFrom(passed, total),
    passed,
    total,
    items,
  };
}

async function probe(
  url: string,
  method: "GET" | "HEAD" | "OPTIONS" = "HEAD"
): Promise<{ ok: boolean; status: number; headers: Headers | null }> {
  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT },
    });
    return { ok: res.ok, status: res.status, headers: res.headers };
  } catch {
    return { ok: false, status: 0, headers: null };
  }
}

function getCertInfo(
  hostname: string
): Promise<{ ok: boolean; validTo?: string; issuer?: string; error?: string }> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, timeout: PROBE_TIMEOUT_MS },
      () => {
        const cert = socket.getPeerCertificate();
        const authorized = socket.authorized;
        socket.end();
        if (!cert || Object.keys(cert).length === 0) {
          resolve({ ok: false, error: "No certificate returned" });
          return;
        }
        
        const issuerObj = cert.issuer as Record<string, any>;
        const issuerName = issuerObj?.O || issuerObj?.CN || "unknown";

        resolve({
          ok: authorized,
          validTo: cert.valid_to,
          issuer: typeof issuerName === "string" ? issuerName : "unknown",
          error: authorized ? undefined : (socket as any).authorizationError?.toString(),
        });
      }
    );
    socket.on("error", (err) => resolve({ ok: false, error: err.message }));
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ ok: false, error: "Connection timed out" });
    });
  });
}

const AI_BUILDER_SIGNATURES: { pattern: RegExp; label: string }[] = [
  { pattern: /lovable\.dev|lovableproject/i, label: "Lovable builder fingerprint" },
  { pattern: /bolt\.new/i, label: "Bolt.new fingerprint" },
  { pattern: /v0\.dev|v0-generated/i, label: "Vercel v0 fingerprint" },
  { pattern: /same\.new/i, label: "Same.new fingerprint" },
  { pattern: /lorem ipsum/i, label: "unreplaced Lorem Ipsum placeholder text" },
  { pattern: /todo:|fixme:/i, label: "leftover TODO/FIXME comment in shipped HTML" },
];

// ---------- the engine ----------

export async function runAudit(rawUrl: string): Promise<AuditResult> {
  const targetUrl = normalizeUrl(rawUrl);
  const hostname = new URL(targetUrl).hostname;

  const start = Date.now();
  const res = await fetch(targetUrl, {
    redirect: "follow",
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const html = await res.text();
  const responseTimeMs = Date.now() - start;
  const finalUrl = res.url || targetUrl;
  const $ = cheerio.load(html);

  const [robotsRes, sitemapRes, adsRes, dnsResult] = await Promise.all([
    probe(`https://${hostname}/robots.txt`, "GET").then(async (r) =>
      r.ok ? await (await fetch(`https://${hostname}/robots.txt`)).text() : null
    ),
    probe(`https://${hostname}/sitemap.xml`),
    probe(`https://${hostname}/ads.txt`),
    Promise.allSettled([
      dns.resolveTxt(hostname),
      dns.resolveTxt(`_dmarc.${hostname}`),
      dns.resolveCaa(hostname),
    ]),
  ]);

  const [spfSettled, dmarcSettled, caaSettled] = dnsResult;
  const tlsInfo = targetUrl.startsWith("https://") ? await getCertInfo(hostname) : null;
  const optionsProbe = await probe(finalUrl, "OPTIONS");

  const categories: AuditCategory[] = [];

  // --- SEO ---
  const title = $("title").first().text().trim();
  const metaDescription = $('meta[name="description"]').attr("content")?.trim() || "";
  const canonical = $('link[rel="canonical"]');
  const h1Count = $("h1").length;
  const jsonLd = $('script[type="application/ld+json"]');
  let jsonLdValid = 0;
  jsonLd.each((_, el) => {
    try {
      JSON.parse($(el).contents().text());
      jsonLdValid += 1;
    } catch {
      /* invalid JSON-LD block, don't count it */
    }
  });

  categories.push(
    category("seo", "SEO", "Crawlability, indexability, and on-page search signals.", [
      {
        label: "Title tag",
        status: title.length >= 10 && title.length <= 60 ? "pass" : title ? "warn" : "fail",
        detail: title ? `${title.length} characters: "${title}"` : "No <title> tag found.",
      },
      {
        label: "Meta description",
        status: metaDescription
          ? metaDescription.length >= 50 && metaDescription.length <= 160
            ? "pass"
            : "warn"
          : "fail",
        detail: metaDescription
          ? `${metaDescription.length} characters.`
          : "No meta description found.",
      },
      {
        label: "Canonical tag",
        status: canonical.length === 1 ? "pass" : canonical.length > 1 ? "warn" : "fail",
        detail:
          canonical.length === 1
            ? `Found: ${canonical.attr("href")}`
            : canonical.length > 1
              ? `${canonical.length} canonical tags found — should be exactly one.`
              : "Missing — risk of duplicate-content dilution.",
      },
      {
        label: "H1 heading",
        status: h1Count === 1 ? "pass" : h1Count === 0 ? "fail" : "warn",
        detail: `${h1Count} <h1> tag(s) found on the page.`,
      },
      {
        label: "robots.txt",
        status: robotsRes ? "pass" : "fail",
        detail: robotsRes
          ? `Found, ${robotsRes.split("\n").filter(Boolean).length} line(s).`
          : "Not found at /robots.txt.",
      },
      {
        label: "sitemap.xml",
        status: sitemapRes.ok ? "pass" : "warn",
        detail: sitemapRes.ok ? "Found at /sitemap.xml." : "Not found at /sitemap.xml.",
      },
      {
        label: "Structured data (JSON-LD)",
        status: jsonLdValid > 0 ? "pass" : "warn",
        detail:
          jsonLdValid > 0
            ? `${jsonLdValid} valid JSON-LD block(s) found.`
            : "No valid JSON-LD structured data found.",
      },
    ])
  );

  // --- Performance ---
  const scriptCount = $("script[src]").length;
  const stylesheetCount = $('link[rel="stylesheet"]').length;
  const imgCount = $("img").length;
  const pageSizeKb = Math.round(Buffer.byteLength(html, "utf8") / 1024);

  categories.push(
    category(
      "performance",
      "Performance",
      "Measured directly from this fetch — response time and page weight, not a lab simulation.",
      [
        {
          label: "Server response time",
          status: responseTimeMs < 600 ? "pass" : responseTimeMs < 1500 ? "warn" : "fail",
          detail: `${responseTimeMs}ms for the initial HTML document.`,
        },
        {
          label: "HTML document weight",
          status: pageSizeKb < 100 ? "pass" : pageSizeKb < 300 ? "warn" : "fail",
          detail: `${pageSizeKb}KB of HTML (not counting images/scripts loaded after).`,
        },
        {
          label: "Render-blocking resources",
          status: stylesheetCount + scriptCount < 15 ? "pass" : "warn",
          detail: `${scriptCount} script tag(s) and ${stylesheetCount} stylesheet(s) referenced in the document.`,
        },
        {
          label: "Real-User Experience (CrUX)",
          status: "skipped",
          detail: "Couldn't run — requires a Chrome UX Report API key, not configured yet.",
        },
      ]
    )
  );

  // --- Security headers ---
  const h = res.headers;
  categories.push(
    category("security-headers", "Security Headers", "Real HTTP response headers that protect visitors.", [
      {
        label: "Strict-Transport-Security (HSTS)",
        status: h.get("strict-transport-security") ? "pass" : "fail",
        detail: h.get("strict-transport-security") || "Header not present.",
      },
      {
        label: "Content-Security-Policy",
        status: h.get("content-security-policy") ? "pass" : "fail",
        detail: h.get("content-security-policy") || "No CSP header — no defense against injected scripts.",
      },
      {
        label: "X-Frame-Options",
        status: h.get("x-frame-options") ? "pass" : "warn",
        detail: h.get("x-frame-options") || "Not set — page can be embedded in a hostile iframe.",
      },
      {
        label: "X-Content-Type-Options",
        status: h.get("x-content-type-options") === "nosniff" ? "pass" : "warn",
        detail: h.get("x-content-type-options") || "Not set to 'nosniff'.",
      },
      {
        label: "Referrer-Policy",
        status: h.get("referrer-policy") ? "pass" : "warn",
        detail: h.get("referrer-policy") || "Not set.",
      },
      {
        label: "Permissions-Policy",
        status: h.get("permissions-policy") ? "pass" : "warn",
        detail: h.get("permissions-policy") || "Not set.",
      },
    ])
  );

  // --- SSL / TLS ---
  categories.push(
    category("tls", "SSL / TLS Certificate", "Live TLS handshake and certificate inspection.", [
      {
        label: "Served over HTTPS",
        status: targetUrl.startsWith("https://") ? "pass" : "fail",
        detail: targetUrl.startsWith("https://") ? "Confirmed." : "Site is not served over HTTPS.",
      },
      {
        label: "Certificate trusted",
        status: tlsInfo ? (tlsInfo.ok ? "pass" : "fail") : "skipped",
        detail: tlsInfo
          ? tlsInfo.ok
            ? `Issued by ${tlsInfo.issuer}, valid until ${tlsInfo.validTo}.`
            : tlsInfo.error || "Certificate is not trusted."
          : "Skipped — site is not HTTPS.",
      },
    ])
  );

  // --- Email authentication ---
  const spfRecords =
    spfSettled.status === "fulfilled" ? spfSettled.value.map((r) => r.join("")) : [];
  const spf = spfRecords.find((r) => r.startsWith("v=spf1"));
  const dmarcRecords =
    dmarcSettled.status === "fulfilled" ? dmarcSettled.value.map((r) => r.join("")) : [];
  const dmarc = dmarcRecords.find((r) => r.startsWith("v=DMARC1"));

  categories.push(
    category(
      "email-auth",
      "Email Authentication (SPF/DKIM/DMARC)",
      "Live DNS TXT record checks for domain email spoofing protection.",
      [
        {
          label: "SPF record",
          status: spf ? "pass" : "fail",
          detail: spf || "No v=spf1 TXT record found on the root domain.",
        },
        {
          label: "DMARC record",
          status: dmarc ? "pass" : "fail",
          detail: dmarc || `No v=DMARC1 TXT record found at _dmarc.${hostname}.`,
        },
        {
          label: "DKIM",
          status: "skipped",
          detail: "Couldn't verify automatically — DKIM lookup needs a known selector.",
        },
      ]
    )
  );

  // --- DNS security ---
  const caaRecords = caaSettled.status === "fulfilled" ? caaSettled.value : [];
  categories.push(
    category(
      "dns-security",
      "DNS Security (CAA & DNSSEC)",
      "Live DNS checks for certificate-issuance restrictions.",
      [
        {
          label: "CAA record",
          status: caaRecords.length > 0 ? "pass" : "warn",
          detail:
            caaRecords.length > 0
              ? `${caaRecords.length} CAA record(s) restricting who can issue certificates.`
              : "No CAA record — any CA can issue a certificate for this domain.",
        },
        {
          label: "DNSSEC",
          status: "skipped",
          detail: "Couldn't verify from this environment — needs a resolver that returns RRSIG records.",
        },
      ]
    )
  );

  // --- Server hardening ---
  const allowHeader = optionsProbe.headers?.get("allow") || "";
  const riskyMethods = ["PUT", "DELETE", "TRACE", "CONNECT"].filter((m) =>
    allowHeader.toUpperCase().includes(m)
  );
  categories.push(
    category("server-hardening", "Server Hardening", "Safe, read-only probes for risky HTTP methods.", [
      {
        label: "Risky HTTP methods exposed",
        status: riskyMethods.length === 0 ? "pass" : "fail",
        detail:
          riskyMethods.length === 0
            ? allowHeader
              ? `Allow header: ${allowHeader}`
              : "Server did not expose an Allow header."
            : `Allow header exposes: ${riskyMethods.join(", ")}.`,
      },
      {
        label: "Server/X-Powered-By header",
        status: h.get("server") || h.get("x-powered-by") ? "warn" : "pass",
        detail: [h.get("server"), h.get("x-powered-by")].filter(Boolean).join(", ") || "Not disclosed.",
      },
    ])
  );

  // --- Meta tags & social ---
  const ogTags = ["og:title", "og:description", "og:image", "og:url"].map((p) => ({
    prop: p,
    value: $(`meta[property="${p}"]`).attr("content"),
  }));
  const twitterCard = $('meta[name="twitter:card"]').attr("content");
  categories.push(
    category("social-metadata", "Social Metadata", "Open Graph and Twitter Card tags, live-checked.", [
      ...ogTags.map((t) => ({
        label: t.prop,
        status: (t.value ? "pass" : "warn") as CheckStatus,
        detail: t.value || "Not set.",
      })),
      {
        label: "twitter:card",
        status: (twitterCard ? "pass" : "warn") as CheckStatus,
        detail: twitterCard || "Not set.",
      },
    ])
  );

  // --- Mobile responsiveness ---
  const viewport = $('meta[name="viewport"]').attr("content") || "";
  const appleTouchIcon = $('link[rel="apple-touch-icon"]').length > 0;
  const manifestLinked = $('link[rel="manifest"]').length > 0;
  categories.push(
    category(
      "mobile",
      "Mobile Responsiveness",
      "Viewport configuration and touch/PWA icon checks.",
      [
        {
          label: "Viewport meta tag",
          status: viewport.includes("width=device-width") ? "pass" : "fail",
          detail: viewport || "No viewport meta tag found.",
        },
        {
          label: "Apple touch icon",
          status: appleTouchIcon ? "pass" : "warn",
          detail: appleTouchIcon ? "Present." : "Not found.",
        },
        {
          label: "Web app manifest",
          status: manifestLinked ? "pass" : "warn",
          detail: manifestLinked ? "Linked in <head>." : "No manifest.json linked.",
        },
      ]
    )
  );

  // --- HTML structure ---
  const hasDoctype = /^<!doctype html>/i.test(html.trim());
  const langAttr = $("html").attr("lang");
  const semanticTags = ["header", "nav", "main", "footer"].filter((t) => $(t).length > 0);
  categories.push(
    category("html-structure", "HTML Structure", "Document validity and semantic markup quality.", [
      {
        label: "HTML5 doctype",
        status: hasDoctype ? "pass" : "fail",
        detail: hasDoctype ? "Present." : "Missing <!DOCTYPE html>.",
      },
      {
        label: "lang attribute",
        status: langAttr ? "pass" : "fail",
        detail: langAttr ? `Set to "${langAttr}".` : "No lang attribute on <html> — hurts screen readers.",
      },
      {
        label: "Semantic landmarks",
        status: semanticTags.length >= 3 ? "pass" : "warn",
        detail: `Found: ${semanticTags.join(", ") || "none"}.`,
      },
    ])
  );

  // --- Accessibility ---
  const imgsMissingAlt = $("img").filter((_, el) => !$(el).attr("alt")).length;
  categories.push(
    category(
      "accessibility",
      "Accessibility",
      "Static markup checks only — this is not a full WCAG audit.",
      [
        {
          label: "Images with alt text",
          status: imgCount === 0 ? "skipped" : imgsMissingAlt === 0 ? "pass" : "fail",
          detail:
            imgCount === 0
              ? "No <img> tags found."
              : `${imgCount - imgsMissingAlt}/${imgCount} images have an alt attribute.`,
        },
        {
          label: "Document language",
          status: langAttr ? "pass" : "fail",
          detail: langAttr ? `Declared as "${langAttr}"` : "Missing lang attribute.",
        },
      ]
    )
  );

  // --- Third-party scripts ---
  const scriptSrcs = $("script[src]")
    .map((_, el) => $(el).attr("src"))
    .get()
    .filter((s): s is string => Boolean(s));
  const externalDomains = Array.from(
    new Set(
      scriptSrcs
        .filter((s) => /^https?:\/\//i.test(s))
        .map((s) => {
          try {
            return new URL(s).hostname;
          } catch {
            return null;
          }
        })
        .filter((d): d is string => Boolean(d) && d !== hostname)
    )
  );
  categories.push(
    category(
      "third-party",
      "Third-Party Scripts",
      "External script domains detected and listed.",
      [
        {
          label: "External script domains",
          status: externalDomains.length <= 5 ? "pass" : "warn",
          detail:
            externalDomains.length > 0
              ? externalDomains.join(", ")
              : "No third-party script domains detected.",
        },
      ]
    )
  );

  // --- Image optimization ---
  const imgsMissingDims = $("img").filter(
  (_, el) => !$(el).attr("width") || !$(el).attr("height")
).length;
const imgsLazy = $("img[loading='lazy']").length;
  categories.push(
    category("image-optimization", "Image Optimization", "Sizing and lazy-loading attributes.", [
      {
        label: "Width/height attributes",
        status: imgCount === 0 ? "skipped" : imgsMissingDims === 0 ? "pass" : "warn",
        detail:
          imgCount === 0
            ? "No images found."
            : `${imgCount - imgsMissingDims}/${imgCount} images set explicit width/height (prevents layout shift).`,
      },
      {
        label: "Lazy loading",
        status: imgCount === 0 ? "skipped" : imgsLazy > 0 ? "pass" : "warn",
        detail: imgCount === 0 ? "No images found." : `${imgsLazy}/${imgCount} images use loading="lazy".`,
      },
    ])
  );

  // --- Broken links ---
  const links = Array.from(
    new Set(
      $("a[href]")
        .map((_, el) => $(el).attr("href"))
        .get()
        .filter((href): href is string => Boolean(href) && !href.startsWith("#") && !href.startsWith("mailto:"))
        .map((href) => {
          try {
            return new URL(href, finalUrl).toString();
          } catch {
            return null;
          }
        })
        .filter((u): u is string => Boolean(u))
    )
  ).slice(0, MAX_LINKS_TO_CHECK);

  const linkChecks = await Promise.all(links.map((link) => probe(link, "HEAD")));
  const brokenLinks = links.filter((_, i) => !linkChecks[i].ok || linkChecks[i].status >= 400);

  categories.push(
    category(
      "broken-links",
      "Broken Links",
      `Live-checked ${links.length} link(s) found on the page (first ${MAX_LINKS_TO_CHECK}).`,
      links.length === 0
        ? [{ label: "Links found", status: "skipped", detail: "No checkable links found on the page." }]
        : [
            {
              label: "Links returning an error",
              status: brokenLinks.length === 0 ? "pass" : "fail",
              detail:
                brokenLinks.length === 0
                  ? `All ${links.length} checked link(s) responded normally.`
                  : `${brokenLinks.length}/${links.length} link(s) failed: ${brokenLinks.slice(0, 3).join(", ")}`,
            },
          ]
    )
  );

  // --- Trust signals ---
  const [securityTxt, faviconLinked] = await Promise.all([
    probe(`https://${hostname}/.well-known/security.txt`),
    Promise.resolve($('link[rel*="icon"]').length > 0),
  ]);
  categories.push(
    category(
      "trust-signals",
      "Trust Signals",
      "Vulnerability disclosure policy and favicon/manifest presence.",
      [
        {
          label: "security.txt",
          status: securityTxt.ok ? "pass" : "warn",
          detail: securityTxt.ok ? "Found at /.well-known/security.txt." : "Not found.",
        },
        {
          label: "Favicon",
          status: faviconLinked ? "pass" : "warn",
          detail: faviconLinked ? "Linked in <head>." : 'No <link rel="icon"> found.',
        },
        {
          label: "Web app manifest",
          status: manifestLinked ? "pass" : "warn",
          detail: manifestLinked ? "Linked in <head>." : "Not found.",
        },
      ]
    )
  );

  // --- AI crawler readiness ---
  const robotsLower = (robotsRes || "").toLowerCase();
  const mentionsAiCrawlers = ["gptbot", "google-extended", "ccbot", "anthropic-ai", "claudebot"].some(
    (bot) => robotsLower.includes(bot)
  );
  const llmsTxt = await probe(`https://${hostname}/llms.txt`);
  categories.push(
    category(
      "ai-crawler",
      "AI Crawler Readiness",
      "Whether robots.txt and llms.txt speak to AI answer-engine crawlers.",
      [
        {
          label: "AI crawler rules in robots.txt",
          status: mentionsAiCrawlers ? "pass" : "warn",
          detail: mentionsAiCrawlers
            ? "robots.txt has explicit rules for AI crawlers."
            : "No GPTBot/Google-Extended/ClaudeBot rules found — default access applies.",
        },
        {
          label: "llms.txt",
          status: llmsTxt.ok ? "pass" : "warn",
          detail: llmsTxt.ok ? "Found at /llms.txt." : "Not found.",
        },
      ]
    )
  );

  // --- Monetization signals ---
  const adNetworkHit = /doubleclick\.net|googlesyndication|adsystem\.amazon/i.test(html);
  categories.push(
    category(
      "monetization",
      "Basic Monetization Setup",
      "ads.txt and common ad-network script detection.",
      [
        {
          label: "ads.txt",
          status: adsRes.ok ? "pass" : "warn",
          detail: adsRes.ok ? "Found at /ads.txt." : "Not found — required if the site sells ads directly.",
        },
        {
          label: "Ad network scripts",
          status: adNetworkHit ? "pass" : "warn",
          detail: adNetworkHit
            ? "Detected a known ad-network script."
            : "No known ad-network script detected on this page.",
        },
      ]
    )
  );

  // --- AI-generated / vibe-coded pattern signals ---
  const foundSignatures = AI_BUILDER_SIGNATURES.filter((s) => s.pattern.test(html));
  categories.push(
    category(
      "ai-pattern",
      "AI-Generated / Vibe-Coded Pattern Signals",
      "Heuristic scan for common AI-builder fingerprints and leftover placeholder content.",
      [
        {
          label: "Builder fingerprints",
          status: foundSignatures.length === 0 ? "pass" : "warn",
          detail:
            foundSignatures.length === 0
              ? "No known AI-builder fingerprints found in the shipped HTML."
              : `Found: ${foundSignatures.map((s) => s.label).join(", ")}.`,
        },
      ]
    )
  );

  // ---------- priority fixes ----------
  const fixes: PriorityFix[] = [];

  const csp = categories.find((c) => c.id === "security-headers")!.items.find((i) => i.label.includes("CSP") || i.label.includes("Content-Security-Policy"));
  if (csp?.status === "fail") {
    fixes.push({
      categoryId: "security-headers",
      categoryLabel: "Security Headers",
      title: "Content-Security-Policy header",
      evidence: "Inspected the live HTTP response headers for this page — no Content-Security-Policy header was present.",
      recommendation:
        "Add a Content-Security-Policy header. Start locked to 'self' and widen only for origins the page actually needs.",
      diff: `# response header\n+ Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'`,
    });
  }

  const hsts = categories.find((c) => c.id === "security-headers")!.items.find((i) => i.label.includes("HSTS"));
  if (hsts?.status === "fail") {
    fixes.push({
      categoryId: "security-headers",
      categoryLabel: "Security Headers",
      title: "Strict-Transport-Security header",
      evidence: "No HSTS header was present on the response, so browsers won't force HTTPS on repeat visits.",
      recommendation: "Add HSTS with a long max-age once you're confident every subdomain serves HTTPS.",
      diff: `# response header\n+ Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`,
    });
  }

  const metaDescItem = categories.find((c) => c.id === "seo")!.items.find((i) => i.label === "Meta description");
  if (metaDescItem?.status === "fail") {
    fixes.push({
      categoryId: "seo",
      categoryLabel: "SEO",
      title: "Missing meta description",
      evidence: "No <meta name=\"description\"> tag was found in the document head.",
      recommendation: "Add a 50–160 character description summarizing the page for search results.",
      diff: `<!-- <head> -->\n+ <meta name="description" content="One clear sentence describing this page.">`,
    });
  }

  const viewportItem = categories.find((c) => c.id === "mobile")!.items.find((i) => i.label === "Viewport meta tag");
  if (viewportItem?.status === "fail") {
    fixes.push({
      categoryId: "mobile",
      categoryLabel: "Mobile Responsiveness",
      title: "Missing viewport meta tag",
      evidence: "No viewport meta tag was found — mobile browsers will render the page at desktop width and scale it down.",
      recommendation: "Add the standard responsive viewport tag.",
      diff: `<!-- <head> -->\n+ <meta name="viewport" content="width=device-width, initial-scale=1">`,
    });
  }

  const spfItem = categories.find((c) => c.id === "email-auth")!.items.find((i) => i.label === "SPF record");
  if (spfItem?.status === "fail") {
    fixes.push({
      categoryId: "email-auth",
      categoryLabel: "Email Authentication",
      title: "Missing SPF record",
      evidence: `No v=spf1 TXT record was found on ${hostname}, so nothing stops other servers from spoofing this domain in email.`,
      recommendation: "Add an SPF TXT record listing your legitimate mail senders.",
      diff: `# DNS TXT record on ${hostname}\n+ v=spf1 include:_spf.google.com ~all`,
    });
  }

  const brokenLinksItem = categories.find((c) => c.id === "broken-links")!.items[0];
  if (brokenLinksItem?.status === "fail") {
    fixes.push({
      categoryId: "broken-links",
      categoryLabel: "Broken Links",
      title: "Broken links on the page",
      evidence: brokenLinksItem.detail,
      recommendation: "Update or remove the failing link(s) — broken links hurt both users and crawl budget.",
    });
  }

  const overallScore =
    Math.round(
      (categories.filter((c) => c.score >= 0).reduce((sum, c) => sum + c.score, 0) /
        Math.max(1, categories.filter((c) => c.score >= 0).length)) *
        10
    ) / 10;

  return {
    requestedUrl: rawUrl,
    finalUrl,
    hostname,
    fetchedAt: new Date().toISOString(),
    responseTimeMs,
    overallScore,
    categories,
    fixes,
  };
}