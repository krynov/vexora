import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import { isIP } from "node:net";
import tls from "node:tls";
import { safeFetch } from "./http";
import { resolvePublicAddresses } from "./guard";
import type { AuditCategory, AuditResult, CheckItem, CheckStatus, PriorityFix } from "./types";

const FETCH_TIMEOUT_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;
const MAX_LINKS_TO_CHECK = 12;
// Cap the decompressed HTML we parse. A malicious site can otherwise stream
// gigabytes into the serverless function and exhaust its memory.
const MAX_HTML_BYTES = 2_000_000;

// ---------- small helpers ----------

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

/**
 * A warning is half a point rather than a zero. Previously a single minor
 * warning could drag a whole category to 0.0, which read as a false negative
 * to anyone whose site was actually fine apart from optional hardening.
 */
function statusPoints(status: CheckStatus): number {
  if (status === "pass") return 1;
  if (status === "warn") return 0.5;
  return 0;
}

function category(
  id: string,
  title: string,
  description: string,
  items: CheckItem[]
): AuditCategory {
  const scored = items.filter((i) => i.status !== "skipped");
  const passed = scored.filter((i) => i.status === "pass").length;
  const total = scored.length;
  const points = scored.reduce((sum, item) => sum + statusPoints(item.status), 0);
  return {
    id,
    title,
    description,
    score: total === 0 ? -1 : Math.round((points / total) * 100) / 10,
    passed,
    total,
    items,
  };
}

interface ProbeResult {
  ok: boolean;
  status: number;
  headers: Headers | null;
}

async function probeAttempt(
  url: string,
  method: "GET" | "HEAD" | "OPTIONS"
): Promise<ProbeResult> {
  try {
    const res = await safeFetch(url, {
      method,
      timeoutMs: PROBE_TIMEOUT_MS,
      readBody: false,
    });
    return { ok: res.ok, status: res.status, headers: res.headers };
  } catch {
    return { ok: false, status: 0, headers: null };
  }
}

async function probe(
  url: string,
  method: "GET" | "HEAD" | "OPTIONS" = "HEAD"
): Promise<ProbeResult> {
  const first = await probeAttempt(url, method);
  // Some servers reject HEAD but serve the resource fine over GET. Retrying
  // avoids reporting healthy links as broken.
  if (method === "HEAD" && [403, 405, 501].includes(first.status)) {
    return probeAttempt(url, "GET");
  }
  return first;
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await safeFetch(url, {
      method: "GET",
      timeoutMs: PROBE_TIMEOUT_MS,
      maxBytes: 512_000,
    });
    if (!res.ok) return null;
    return res.text ?? "";
  } catch {
    return null;
  }
}

async function getCertInfo(
  hostname: string
): Promise<{ ok: boolean; validTo?: string; issuer?: string; error?: string }> {
  // Pin the validated address so the TLS handshake cannot be rebound to an
  // internal host after the initial check.
  let address: string;
  try {
    const records = await resolvePublicAddresses(hostname);
    address = records[0].address;
  } catch {
    return { ok: false, error: "Host could not be resolved to a public address" };
  }

  const bare = hostname.replace(/^\[|\]$/g, "");

  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: address,
        port: 443,
        timeout: PROBE_TIMEOUT_MS,
        ...(isIP(bare) ? {} : { servername: bare }),
      },
      () => {
        const cert = socket.getPeerCertificate();
        const authorized = socket.authorized;
        socket.end();
        if (!cert || Object.keys(cert).length === 0) {
          resolve({ ok: false, error: "No certificate returned" });
          return;
        }
        
        const issuerObj = cert.issuer as Record<string, unknown>;
        const issuerName = issuerObj?.O || issuerObj?.CN || "unknown";

        resolve({
          ok: authorized,
          validTo: cert.valid_to,
          issuer: typeof issuerName === "string" ? issuerName : "unknown",
          error: authorized ? undefined : socket.authorizationError?.toString(),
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
  const res = await safeFetch(targetUrl, {
    method: "GET",
    timeoutMs: FETCH_TIMEOUT_MS,
    maxBytes: MAX_HTML_BYTES,
  });
  const html = res.text ?? "";
  const responseTimeMs = Date.now() - start;
  const finalUrl = res.finalUrl || targetUrl;
  const finalHostname = new URL(finalUrl).hostname || hostname;
  const auditHost = finalHostname;
  const origin = new URL(finalUrl).origin;
  const isHttps = new URL(finalUrl).protocol === "https:";
  const $ = cheerio.load(html);

  const [
    robotsRes,
    sitemapRes,
    adsRes,
    dnsResult,
    tlsInfo,
    optionsProbe,
    securityTxt,
    llmsTxt,
  ] = await Promise.all([
    fetchText(`${origin}/robots.txt`),
    probe(`${origin}/sitemap.xml`),
    probe(`${origin}/ads.txt`),
    Promise.allSettled([
      dns.resolveTxt(auditHost),
      dns.resolveTxt(`_dmarc.${auditHost}`),
      dns.resolveCaa(auditHost),
    ]),
    // Independent probes run together so a slow target can't hold the
    // serverless function open one timeout at a time.
    isHttps ? getCertInfo(auditHost) : Promise.resolve(null),
    probe(finalUrl, "OPTIONS"),
    probe(`${origin}/.well-known/security.txt`),
    probe(`${origin}/llms.txt`),
  ]);

  const [spfSettled, dmarcSettled, caaSettled] = dnsResult;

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
  const contentEncoding = res.headers.get("content-encoding") || "";

  categories.push(
    category(
      "performance",
      "Performance",
      "Measured directly from this fetch — response time and page weight, not a lab simulation.",
      [
        {
          label: "Server response time",
          status: responseTimeMs < 800 ? "pass" : responseTimeMs < 2000 ? "warn" : "fail",
          detail: `${responseTimeMs}ms for the initial HTML document.`,
        },
        {
          label: "HTML document weight",
          status: pageSizeKb < 150 ? "pass" : pageSizeKb < 400 ? "warn" : "fail",
          detail: `${pageSizeKb}KB of HTML (not counting images/scripts loaded after).`,
        },
        {
          label: "Compression",
          status: contentEncoding ? "pass" : "warn",
          detail: contentEncoding
            ? `The HTML response is compressed with ${contentEncoding}.`
            : "No Content-Encoding header — text is being sent uncompressed.",
        },
        {
          label: "Referenced scripts & stylesheets",
          status:
            scriptCount + stylesheetCount < 15
              ? "pass"
              : scriptCount + stylesheetCount < 30
                ? "warn"
                : "fail",
          detail: `${scriptCount} external script(s) and ${stylesheetCount} stylesheet(s) referenced in the document.`,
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
        status: !isHttps
          ? "skipped"
          : h.get("strict-transport-security")
            ? "pass"
            : "fail",
        detail: !isHttps
          ? "Skipped — the page is not served over HTTPS."
          : h.get("strict-transport-security") || "Header not present.",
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
        status: isHttps ? "pass" : "fail",
        detail: isHttps ? "Confirmed." : "Site is not served over HTTPS.",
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
      "Email Authentication (SPF/DMARC)",
      "Live DNS TXT record checks for domain email spoofing protection.",
      [
        {
          label: "SPF record",
          status: spf ? "pass" : "warn",
          detail: spf
            ? spf
            : `No v=spf1 TXT record on ${auditHost}. Only a problem if this domain sends email.`,
        },
        {
          label: "DMARC record",
          status: dmarc ? "pass" : "warn",
          detail: dmarc
            ? dmarc
            : `No v=DMARC1 TXT record at _dmarc.${auditHost}. Only a problem if this domain sends email.`,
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
  const serverHeader = h.get("server") || "";
  const poweredByHeader = h.get("x-powered-by") || "";
  const leaksVersion = /\d+\.\d+/.test(serverHeader) || /\d+\.\d+/.test(poweredByHeader) || Boolean(poweredByHeader);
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
        label: "Server version disclosure",
        status: leaksVersion ? "warn" : "pass",
        detail: leaksVersion
          ? [serverHeader, poweredByHeader].filter(Boolean).join(" · ")
          : serverHeader
            ? `Server: ${serverHeader} (no version disclosed).`
            : "No version banner disclosed.",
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
  const imgsMissingAlt = $("img").filter((_, el) => $(el).attr("alt") === undefined).length;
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
        .filter((d): d is string => Boolean(d) && d !== auditHost)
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
  // 401/403/405/429 usually means "blocked a bot", not "broken". Keep those
  // separate so a firewall doesn't tank the site's score.
  const blockedStatuses = new Set([401, 403, 405, 429]);
  const blockedLinks = links.filter((_, i) => blockedStatuses.has(linkChecks[i].status));
  const brokenLinks = links.filter((_, i) => {
    const { ok, status } = linkChecks[i];
    return !ok && status !== 0 ? status >= 400 && !blockedStatuses.has(status) : status === 0;
  });

  const linkItems: CheckItem[] = [];
  if (links.length === 0) {
    linkItems.push({
      label: "Links found",
      status: "skipped",
      detail: "No checkable links found on the page.",
    });
  } else if (brokenLinks.length > 0) {
    linkItems.push({
      label: "Links returning an error",
      status: "fail",
      detail: `${brokenLinks.length}/${links.length} link(s) failed: ${brokenLinks.slice(0, 3).join(", ")}`,
    });
  } else if (blockedLinks.length > 0) {
    linkItems.push({
      label: "Links checked",
      status: "warn",
      detail: `${blockedLinks.length}/${links.length} link(s) blocked automated checks (401/403/429), which is common for bot protection — verify those manually.`,
    });
  } else {
    linkItems.push({
      label: "Links checked",
      status: "pass",
      detail: `All ${links.length} checked link(s) responded normally.`,
    });
  }

  categories.push(
    category(
      "broken-links",
      "Broken Links",
      `Live-checked ${links.length} link(s) found on the page (first ${MAX_LINKS_TO_CHECK}).`,
      linkItems
    )
  );

  // --- Trust signals ---
  const faviconLinked = $('link[rel*="icon"]').length > 0;
  categories.push(
    category(
      "trust-signals",
      "Trust Signals",
      "Vulnerability disclosure policy and favicon/manifest presence.",
      [
        {
          label: "security.txt",
          status: securityTxt.ok ? "pass" : "skipped",
          detail: securityTxt.ok
            ? "Found at /.well-known/security.txt."
            : "Not found — an optional disclosure policy for security researchers.",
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
  categories.push(
    category(
      "ai-crawler",
      "AI Crawler Readiness",
      "Optional signals for AI answer-engine crawlers. Missing ones are informational, not failures.",
      [
        {
          label: "AI crawler rules in robots.txt",
          status: mentionsAiCrawlers ? "pass" : "skipped",
          detail: mentionsAiCrawlers
            ? "robots.txt has explicit rules for AI crawlers."
            : robotsRes
              ? "No GPTBot/Google-Extended/ClaudeBot rules — the default (allow) applies."
              : "No robots.txt found, so there are no AI-specific rules.",
        },
        {
          label: "llms.txt",
          status: llmsTxt.ok ? "pass" : "skipped",
          detail: llmsTxt.ok
            ? "Found at /llms.txt."
            : "Not found — an emerging, optional convention for LLM-readable site summaries.",
        },
      ]
    )
  );

  // --- Monetization signals ---
  const adNetworkHit = /doubleclick\.net|googlesyndication|adsystem\.amazon/i.test(html);
  const hasMonetization = adsRes.ok || adNetworkHit;
  categories.push(
    category(
      "monetization",
      "Basic Monetization Setup",
      "ads.txt and common ad-network script detection. Only scored for sites that appear to run ads.",
      hasMonetization
        ? [
            {
              label: "ads.txt",
              status: adsRes.ok ? "pass" : "warn",
              detail: adsRes.ok
                ? "Found at /ads.txt."
                : "Not found — required if the site sells ads directly.",
            },
            {
              label: "Ad network scripts",
              status: adNetworkHit ? "pass" : "warn",
              detail: adNetworkHit
                ? "Detected a known ad-network script."
                : "No known ad-network script detected on this page.",
            },
          ]
        : [
            {
              label: "Ad monetization",
              status: "skipped",
              detail:
                "Not applicable — no ads.txt or ad-network script detected, so there is nothing to grade here.",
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
  if (metaDescItem?.status !== "pass") {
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
  if (spfItem && spfItem.status !== "pass") {
    fixes.push({
      categoryId: "email-auth",
      categoryLabel: "Email Authentication",
      title: "Missing SPF record",
      evidence: `No v=spf1 TXT record was found on ${auditHost}. If this domain sends email, anything can currently spoof it.`,
      recommendation: "Add an SPF TXT record listing your legitimate mail senders.",
      diff: `# DNS TXT record on ${auditHost}\n+ v=spf1 include:_spf.google.com ~all`,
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

  // Security and accessibility issues are weighted a little heavier than
  // optional polish, but every scored category still contributes.
  const CATEGORY_WEIGHTS: Record<string, number> = {
    "security-headers": 1.5,
    tls: 1.5,
    accessibility: 1.25,
    performance: 1.2,
    seo: 1.1,
    "email-auth": 1.1,
  };
  const scoredCategories = categories.filter((c) => c.score >= 0);
  const totalWeight = scoredCategories.reduce(
    (sum, c) => sum + (CATEGORY_WEIGHTS[c.id] ?? 1),
    0
  );
  const overallScore =
    totalWeight === 0
      ? 0
      : Math.round(
          (scoredCategories.reduce(
            (sum, c) => sum + c.score * (CATEGORY_WEIGHTS[c.id] ?? 1),
            0
          ) /
            totalWeight) *
            10
        ) / 10;

  return {
    requestedUrl: rawUrl,
    finalUrl,
    hostname: auditHost,
    fetchedAt: new Date().toISOString(),
    responseTimeMs,
    overallScore,
    categories,
    fixes,
  };
}