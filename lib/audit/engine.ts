import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import { isIP } from "node:net";
import tls from "node:tls";
import type { DetailedPeerCertificate } from "node:tls";
import { safeFetch } from "./http";
import { resolvePublicAddresses } from "./guard";
import { categoryWeight, evaluateCategories, CHECK_CATALOG } from "./checks";
import type { DnsInfo, LinkProbe, ManifestInfo, Signals, TlsInfo } from "./checks";
import { fixSnippetsFor } from "./snippets";
import type { AuditCategory, AuditResult, PriorityFix } from "./types";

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

interface ProbeResult {
  ok: boolean;
  status: number;
  headers: Headers | null;
  finalUrl: string;
}

async function probeAttempt(url: string, method: "GET" | "HEAD" | "OPTIONS"): Promise<ProbeResult> {
  try {
    const res = await safeFetch(url, { method, timeoutMs: PROBE_TIMEOUT_MS, readBody: false });
    return { ok: res.ok, status: res.status, headers: res.headers, finalUrl: res.finalUrl };
  } catch {
    return { ok: false, status: 0, headers: null, finalUrl: url };
  }
}

async function probe(url: string, method: "GET" | "HEAD" | "OPTIONS" = "HEAD"): Promise<ProbeResult> {
  const first = await probeAttempt(url, method);
  // Some servers reject HEAD but serve the resource fine over GET. Retrying
  // avoids reporting healthy links as broken.
  if (method === "HEAD" && [403, 405, 501].includes(first.status)) {
    return probeAttempt(url, "GET");
  }
  return first;
}

async function fetchText(url: string, maxBytes = 512_000): Promise<string | null> {
  try {
    const res = await safeFetch(url, { method: "GET", timeoutMs: PROBE_TIMEOUT_MS, maxBytes });
    if (!res.ok) return null;
    return res.text ?? "";
  } catch {
    return null;
  }
}

function settle<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return promise.then(
    (value) => value,
    () => fallback
  );
}

// ---------- TLS ----------

function countChain(
  cert: DetailedPeerCertificate,
  seen = new Set<unknown>()
): number {
  let depth = 1;
  let current: DetailedPeerCertificate | undefined = cert;
  while (current && current.issuerCertificate && !seen.has(current.issuerCertificate)) {
    seen.add(current.issuerCertificate);
    depth += 1;
    current = current.issuerCertificate;
    if (depth > 10) break;
  }
  return depth;
}

async function getCertInfo(hostname: string): Promise<TlsInfo> {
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
        const cert = socket.getPeerCertificate(true) as DetailedPeerCertificate;
        const authorized = socket.authorized;
        const protocol = socket.getProtocol() ?? "";
        const cipher = socket.getCipher();
        socket.end();
        if (!cert || Object.keys(cert).length === 0) {
          resolve({ ok: false, error: "No certificate returned" });
          return;
        }

        const issuerObj = (cert.issuer ?? {}) as Record<string, unknown>;
        const subjectObj = (cert.subject ?? {}) as Record<string, unknown>;
        const issuerName = issuerObj.O || issuerObj.CN || "unknown";
        const subjectName = subjectObj.CN || subjectObj.O || hostname;
        const sans = String(cert.subjectaltname ?? "")
          .split(",")
          .map((part) => part.trim().replace(/^DNS:/i, "").toLowerCase())
          .filter(Boolean);

        resolve({
          ok: authorized,
          validTo: cert.valid_to,
          validFrom: cert.valid_from,
          issuer: typeof issuerName === "string" ? issuerName : "unknown",
          subject: typeof subjectName === "string" ? subjectName : hostname,
          sans,
          protocol,
          cipher: cipher?.name,
          chainLength: countChain(cert),
          selfSigned:
            Boolean(cert.subject?.CN) &&
            Boolean(cert.issuer?.CN) &&
            cert.subject.CN === cert.issuer.CN,
          serial: cert.serialNumber,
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

// ---------- DNS ----------

/**
 * Registrable-domain heuristic for zone-level DNS queries.
 *
 * NS/SOA/SPF/DMARC live on the zone apex, not on `www.` or another subdomain.
 * Querying `dns.resolveNs("www.example.com")` returns ENOTFOUND even though the
 * zone is healthy, so we normalise to the registrable domain first. A short
 * list of common multi-part suffixes covers the usual co.uk-style cases
 * without pulling a full public-suffix list into the serverless bundle.
 */
const MULTI_PART_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.in",
  "com.br",
  "com.mx",
  "co.jp",
  "co.kr",
  "com.cn",
  "com.tr",
  "com.sg",
  "com.hk",
  "co.za",
  "com.ar",
  "com.pl",
  "co.il",
]);

export function registrableDomain(host: string): string {
  const normalized = host.toLowerCase().replace(/\.$/, "");
  if (isIP(normalized)) return normalized;
  const parts = normalized.split(".").filter(Boolean);
  if (parts.length <= 2) return normalized;
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo)) return parts.slice(-3).join(".");
  return lastTwo;
}

function firstTxt(rows: string[][]): string | undefined {
  for (const row of rows) {
    const joined = row.join("");
    if (joined.trim()) return joined.trim();
  }
  return undefined;
}

function dkimRecord(rows: string[][]): string | undefined {
  const joined = firstTxt(rows);
  if (!joined) return undefined;
  return /v=DKIM1|(?:^|;)\s*p=/i.test(joined) ? joined : undefined;
}

async function gatherDns(host: string): Promise<DnsInfo> {
  const zone = registrableDomain(host);
  const wwwHost = host.startsWith("www.") ? host : `www.${zone}`;
  const [
    a,
    aaaa,
    apex,
    mx,
    ns,
    soa,
    txt,
    caa,
    www,
    dmarcTxt,
    dkimDefault,
    dkimGoogle,
    dkimSelector1,
    dkimSelector2,
    mtaStsTxt,
    tlsRptTxt,
    bimiTxt,
  ] = await Promise.all([
    settle(dns.resolve4(host), [] as string[]),
    settle(dns.resolve6(host), [] as string[]),
    settle(dns.resolve4(zone), [] as string[]),
    settle(dns.resolveMx(zone), [] as { exchange: string; priority: number }[]),
    settle(dns.resolveNs(zone), [] as string[]),
    settle(dns.resolveSoa(zone), null as unknown),
    settle(dns.resolveTxt(zone), [] as string[][]),
    settle(dns.resolveCaa(zone), [] as { issue?: string; iodef?: string }[]),
    settle(dns.resolve4(wwwHost), [] as string[]),
    settle(dns.resolveTxt(`_dmarc.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`default._domainkey.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`google._domainkey.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`selector1._domainkey.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`selector2._domainkey.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`_mta-sts.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`_smtp._tls.${zone}`), [] as string[][]),
    settle(dns.resolveTxt(`default._bimi.${zone}`), [] as string[][]),
  ]);

  const flatTxt = txt.map((row) => row.join(""));
  const spf = flatTxt.find((record) => record.startsWith("v=spf1"));
  const dmarc = firstTxt(dmarcTxt);
  const lookupTokens = spf
    ? (spf.match(/(?:^|\s)(include:|a:|mx:|ptr:|exists:|redirect=)/gi) ?? []).length
    : 0;

  return {
    zone,
    emailDomain: zone,
    resolvable: a.length > 0 || aaaa.length > 0 || apex.length > 0,
    a,
    aaaa,
    apexResolves: apex.length > 0,
    mx,
    ns,
    soa: Boolean(soa),
    wwwResolves: www.length > 0,
    txt: flatTxt,
    caa: caa.map((record) => ({ issue: record.issue, iodef: record.iodef })),
    spf,
    dmarc,
    dmarcPolicy: dmarc?.match(/\bp\s*=\s*([a-z]+)/i)?.[1]?.toLowerCase(),
    dmarcRua: Boolean(dmarc && /\brua\s*=/i.test(dmarc)),
    dmarcPct: dmarc?.match(/\bpct\s*=\s*(\d+)/i)?.[1],
    spfAll: spf?.match(/([~+\-?]all)\b/i)?.[1]?.toLowerCase(),
    spfIncludes: spf ? (spf.match(/include:/gi) ?? []).length : 0,
    spfLookups: lookupTokens,
    dkim: {
      default: dkimRecord(dkimDefault),
      google: dkimRecord(dkimGoogle),
      selector1: dkimRecord(dkimSelector1),
      selector2: dkimRecord(dkimSelector2),
    },
    mtaSts: firstTxt(mtaStsTxt),
    tlsRpt: firstTxt(tlsRptTxt),
    bimi: firstTxt(bimiTxt),
  };
}

// ---------- manifest ----------

async function fetchManifest(href: string, origin: string): Promise<ManifestInfo | null> {
  let url: string;
  try {
    url = new URL(href, origin).toString();
  } catch {
    return null;
  }
  try {
    const res = await safeFetch(url, { method: "GET", timeoutMs: PROBE_TIMEOUT_MS, maxBytes: 256_000 });
    if (!res.ok || !res.text) return null;
    const json = JSON.parse(res.text) as Record<string, unknown>;
    const icons = Array.isArray(json.icons) ? (json.icons as Record<string, unknown>[]) : [];
    const sizes = icons.map((icon) => String(icon.sizes ?? ""));
    return {
      ok: true,
      name: typeof json.name === "string" ? json.name : undefined,
      shortName: typeof json.short_name === "string" ? json.short_name : undefined,
      startUrl: typeof json.start_url === "string" ? json.start_url : undefined,
      display: typeof json.display === "string" ? json.display : undefined,
      iconCount: icons.length,
      has192: sizes.some((size) => size.includes("192")),
      has512: sizes.some((size) => size.includes("512")),
      themeColor: typeof json.theme_color === "string" ? json.theme_color : undefined,
      backgroundColor: typeof json.background_color === "string" ? json.background_color : undefined,
    };
  } catch {
    return null;
  }
}

// ---------- engine ----------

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
    robots,
    sitemapProbe,
    adsTxt,
    securityTxt,
    llmsTxtProbe,
    llmsFullProbe,
    aiTxtProbe,
    optionsProbe,
    notFoundProbe,
    httpProbe,
    dnsInfo,
    tlsInfo,
  ] = await Promise.all([
    fetchText(`${origin}/robots.txt`),
    probe(`${origin}/sitemap.xml`),
    fetchText(`${origin}/ads.txt`),
    fetchText(`${origin}/.well-known/security.txt`),
    probe(`${origin}/llms.txt`),
    probe(`${origin}/llms-full.txt`),
    probe(`${origin}/ai.txt`),
    probe(finalUrl, "OPTIONS"),
    probe(`${origin}/__vexora_404_probe__`, "HEAD"),
    isHttps ? probe(`http://${auditHost}/`, "HEAD") : Promise.resolve(null),
    gatherDns(auditHost),
    isHttps ? getCertInfo(auditHost) : Promise.resolve(null),
  ]);

  // ---- links: probe a capped sample so one page can't hold the function ----
  const seen = new Set<string>();
  const linkUrls: string[] = [];
  $("a[href]").each((_, el) => {
    const raw = String($(el).attr("href") ?? "").trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:") || raw.startsWith("javascript:")) return;
    try {
      const url = new URL(raw, finalUrl).toString();
      if (!seen.has(url)) {
        seen.add(url);
        linkUrls.push(url);
      }
    } catch {
      /* ignore malformed hrefs */
    }
  });
  const checkedLinks = linkUrls.slice(0, MAX_LINKS_TO_CHECK);
  const linkChecks = await Promise.all(checkedLinks.map((link) => probe(link, "HEAD")));
  const blockedStatuses = new Set([401, 403, 405, 429]);
  const links: LinkProbe[] = checkedLinks.map((href, index) => {
    const result = linkChecks[index];
    let internal = false;
    try {
      internal = new URL(href).hostname === auditHost;
    } catch {
      internal = false;
    }
    return {
      href,
      internal,
      external: !internal,
      ok: result.ok,
      status: result.status,
      blocked: blockedStatuses.has(result.status),
    };
  });

  // ---- manifest: parse the linked file, not just its presence ----
  const manifestHref = $('link[rel="manifest"]').attr("href");
  const manifest = manifestHref ? await fetchManifest(manifestHref, origin) : null;

  // ---- cookies: Node joins repeated Set-Cookie headers with ", " ----
  const rawCookies = res.headers.get("set-cookie") ?? "";
  const cookies = rawCookies
    ? rawCookies.split(/,(?=\s*[!#$%&'*+\-.^_`|~0-9A-Za-z]+=)/).map((value) => value.trim()).filter(Boolean)
    : [];

  const text = $("body").text().replace(/\s+/g, " ").trim();

  const signals: Signals = {
    requestedUrl: rawUrl,
    finalUrl,
    origin,
    hostname: auditHost,
    isHttps,
    status: res.status,
    html,
    text,
    $,
    headers: res.headers,
    responseTimeMs,
    htmlBytes: Buffer.byteLength(html, "utf8"),
    robots,
    sitemapOk: sitemapProbe.ok,
    adsTxt,
    securityTxt,
    llmsTxtOk: llmsTxtProbe.ok,
    llmsFullOk: llmsFullProbe.ok,
    aiTxtOk: aiTxtProbe.ok,
    manifest,
    dns: dnsInfo,
    tls: tlsInfo,
    httpToHttps: Boolean(httpProbe?.finalUrl?.startsWith("https://")),
    allowMethods: optionsProbe.headers?.get("allow") ?? "",
    notFoundStatus: notFoundProbe.status,
    links,
    cookies,
  };

  const categories = evaluateCategories(signals);

  return {
    requestedUrl: rawUrl,
    finalUrl,
    hostname: auditHost,
    fetchedAt: new Date().toISOString(),
    responseTimeMs,
    overallScore: overallScoreFor(categories),
    categories,
    fixes: priorityFixes(categories, finalUrl),
  };
}

function overallScoreFor(categories: AuditCategory[]): number {
  const scored = categories.filter((category) => category.score >= 0);
  const totalWeight = scored.reduce((sum, category) => sum + categoryWeight(category.id), 0);
  if (totalWeight === 0) return 0;
  const weighted = scored.reduce(
    (sum, category) => sum + category.score * categoryWeight(category.id),
    0
  );
  return Math.round((weighted / totalWeight) * 10) / 10;
}

const RECOMMENDATIONS: Record<string, string> = {
  "security-headers|Content-Security-Policy":
    "Add a Content-Security-Policy header. Start locked to 'self' and widen only for origins the page actually needs.",
  "security-headers|Strict-Transport-Security (HSTS)":
    "Add HSTS with a long max-age once every subdomain serves HTTPS.",
  "security-headers|X-Frame-Options":
    "Set X-Frame-Options: DENY (or a CSP frame-ancestors directive) to stop clickjacking.",
  "security-headers|X-Content-Type-Options":
    "Set X-Content-Type-Options: nosniff so browsers stop guessing MIME types.",
  "email-auth|SPF record":
    "Add an SPF TXT record listing the senders allowed to send mail for this domain.",
  "email-auth|DMARC record":
    "Publish a DMARC record so receivers know what to do with failing mail.",
  "seo|Meta description":
    "Add a 50–160 character description summarizing this page for search results.",
  "seo|Title tag":
    "Write a unique 10–60 character title that names the page and its topic.",
  "mobile|Viewport meta":
    "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.",
  "image-optimization|Width/height attributes":
    "Set explicit width and height on images to prevent layout shift.",
  "image-optimization|Modern formats":
    "Serve WebP or AVIF copies for large JPEG/PNG images.",
  "broken-links|Broken links":
    "Update or remove the failing links — broken links hurt users and crawl budget.",
  "privacy|Privacy policy":
    "Link a privacy policy from the page. Most privacy laws require it.",
  "caching|Cache-Control":
    "Set Cache-Control on the HTML response so repeat visits are cheap.",
};

function priorityFixes(categories: AuditCategory[], url: string): PriorityFix[] {
  const candidates: { category: AuditCategory; label: string; detail: string; weight: number }[] = [];
  for (const category of categories) {
    const weight = categoryWeight(category.id);
    for (const item of category.items) {
      if (item.status === "fail" || item.status === "warn") {
        candidates.push({
          category,
          label: item.label,
          detail: item.detail,
          weight: weight * (item.status === "fail" ? 2 : 1),
        });
      }
    }
  }

  candidates.sort((a, b) => b.weight - a.weight);

  const fixes: PriorityFix[] = [];
  for (const candidate of candidates) {
    if (fixes.length >= 6) break;
    if (fixes.some((fix) => fix.title === candidate.label)) continue;
    const spec = CHECK_CATALOG.find((category) => category.id === candidate.category.id);
    const hint = spec?.checks.find((check) => check.label === candidate.label)?.hint;
    const snippet = fixSnippetsFor(candidate.category.id, candidate.label, url)[0];
    fixes.push({
      categoryId: candidate.category.id,
      categoryLabel: candidate.category.title,
      title: candidate.label,
      evidence: candidate.detail,
      recommendation:
        RECOMMENDATIONS[`${candidate.category.id}|${candidate.label}`] ??
        hint ??
        "Address this finding and re-run the audit to confirm the fix.",
      diff: snippet?.code,
    });
  }
  return fixes;
}
