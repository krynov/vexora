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
import { applyHonestyGuard } from "./honesty";
import { buildConfidenceLedger } from "./confidence";
import { detectContradictions } from "./contradictions";
import { attachSnapshot } from "./snapshot";
import type {
  AuditCategory,
  AuditResult,
  PriorityFix,
  ProbeFailureCode,
  ProbeState,
} from "./types";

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
  error?: string;
  code?: ProbeFailureCode;
}

interface TextProbeResult {
  text: string | null;
  ok: boolean;
  status: number;
  error?: string;
  code?: ProbeFailureCode;
}

const WAF_STATUSES = new Set([401, 403, 429, 451]);

function classifyFetchError(error: unknown): { error: string; code: ProbeFailureCode } {
  const message = error instanceof Error ? error.message : "Probe failed";
  if (/timed?\s*out|timeout/i.test(message)) return { error: message, code: "timeout" };
  if (/redirect/i.test(message)) return { error: message, code: "redirect_loop" };
  if (/certificate|tls|ssl|self[- ]signed/i.test(message)) {
    return { error: message, code: "tls_error" };
  }
  return { error: message, code: "probe_failed" };
}

function statusFailureCode(status: number): ProbeFailureCode | undefined {
  if (WAF_STATUSES.has(status)) return "waf_blocked";
  if (status === 405 || status >= 500) return "http_error";
  return undefined;
}

/**
 * Convert a probe attempt into a blind-spot state. A genuine 404/410 (or any
 * non-blocked 4xx) is a real answer, not a blind spot; blocks, timeouts and
 * server errors are surfaces we could not verify.
 */
function toProbeState(
  id: string,
  surface: string,
  target: string,
  probe: { status: number; error?: string; code?: ProbeFailureCode } | null
): ProbeState | null {
  if (!probe) return null;
  if (probe.error) {
    return {
      id,
      surface,
      target,
      ok: false,
      status: probe.status,
      error: probe.error,
      code: probe.code ?? "probe_failed",
    };
  }
  const code = probe.code ?? statusFailureCode(probe.status);
  if (code) {
    return {
      id,
      surface,
      target,
      ok: false,
      status: probe.status,
      error: `Probe returned HTTP ${probe.status}.`,
      code,
    };
  }
  if (probe.status === 0) {
    return {
      id,
      surface,
      target,
      ok: false,
      status: 0,
      error: "Probe did not receive a response.",
      code: probe.code ?? "unreachable",
    };
  }
  return { id, surface, target, ok: true, status: probe.status };
}

async function probeAttempt(url: string, method: "GET" | "HEAD" | "OPTIONS"): Promise<ProbeResult> {
  try {
    const res = await safeFetch(url, { method, timeoutMs: PROBE_TIMEOUT_MS, readBody: false });
    return {
      ok: res.ok,
      status: res.status,
      headers: res.headers,
      finalUrl: res.finalUrl,
      ...(statusFailureCode(res.status) ? { code: statusFailureCode(res.status) } : {}),
    };
  } catch (error) {
    const failure = classifyFetchError(error);
    return { ok: false, status: 0, headers: null, finalUrl: url, ...failure };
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

async function fetchTextProbe(url: string, maxBytes = 512_000): Promise<TextProbeResult> {
  try {
    const res = await safeFetch(url, { method: "GET", timeoutMs: PROBE_TIMEOUT_MS, maxBytes });
    if (!res.ok) {
      const code = statusFailureCode(res.status);
      return {
        text: null,
        ok: false,
        status: res.status,
        ...(code ? { code, error: `Probe returned HTTP ${res.status}.` } : {}),
      };
    }
    return { text: res.text ?? "", ok: true, status: res.status };
  } catch (error) {
    const failure = classifyFetchError(error);
    return { text: null, ok: false, status: 0, ...failure };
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

interface ManifestFetch {
  info: ManifestInfo | null;
  /** Probe failure metadata when the linked manifest could not be fetched. */
  failure?: { status: number; error: string; code: ProbeFailureCode };
}

async function fetchManifest(href: string, origin: string): Promise<ManifestFetch> {
  let url: string;
  try {
    url = new URL(href, origin).toString();
  } catch {
    return { info: null, failure: { status: 0, error: "Manifest URL is invalid.", code: "probe_failed" } };
  }
  try {
    const res = await safeFetch(url, { method: "GET", timeoutMs: PROBE_TIMEOUT_MS, maxBytes: 256_000 });
    if (!res.ok || !res.text) {
      const failureCode = statusFailureCode(res.status);
      if (failureCode) {
        return {
          info: null,
          failure: {
            status: res.status,
            error: `Manifest fetch returned HTTP ${res.status}.`,
            code: failureCode,
          },
        };
      }
      return { info: null };
    }
    const json = JSON.parse(res.text) as Record<string, unknown>;
    const icons = Array.isArray(json.icons) ? (json.icons as Record<string, unknown>[]) : [];
    const sizes = icons.map((icon) => String(icon.sizes ?? ""));
    return {
      info: {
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
      },
    };
  } catch (error) {
    const failure = classifyFetchError(error);
    return { info: null, failure: { status: 0, ...failure } };
  }
}

// ---------- engine ----------

export interface RunAuditOptions {
  /** Earlier audit of the same host, used for deterministic snapshot delta. */
  previousSnapshot?: AuditResult | null;
}

export async function runAudit(
  rawUrl: string,
  options: RunAuditOptions = {}
): Promise<AuditResult> {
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
    robotsProbe,
    sitemapProbe,
    adsProbe,
    securityTxtProbe,
    llmsTxtProbe,
    llmsFullProbe,
    aiTxtProbe,
    optionsProbe,
    notFoundProbe,
    httpProbe,
    dnsInfo,
    tlsInfo,
  ] = await Promise.all([
    fetchTextProbe(`${origin}/robots.txt`),
    probe(`${origin}/sitemap.xml`),
    fetchTextProbe(`${origin}/ads.txt`),
    fetchTextProbe(`${origin}/.well-known/security.txt`),
    probe(`${origin}/llms.txt`),
    probe(`${origin}/llms-full.txt`),
    probe(`${origin}/ai.txt`),
    probe(finalUrl, "OPTIONS"),
    probe(`${origin}/__vexora_404_probe__`, "HEAD"),
    isHttps ? probe(`http://${auditHost}/`, "HEAD") : Promise.resolve(null),
    gatherDns(auditHost),
    isHttps ? getCertInfo(auditHost) : Promise.resolve(null),
  ]);
  const robots = robotsProbe.text;
  const adsTxt = adsProbe.text;
  const securityTxt = securityTxtProbe.text;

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
  const manifestOutcome = manifestHref ? await fetchManifest(manifestHref, origin) : null;
  const manifest = manifestOutcome?.info ?? null;

  // ---- probe states: surfaces that were blocked, timed out or failed ----
  const probeStates: ProbeState[] = [];
  const pushProbe = (state: ProbeState | null | undefined) => {
    if (state) probeStates.push(state);
  };

  if (WAF_STATUSES.has(res.status) || res.status >= 500) {
    pushProbe({
      id: "main-document",
      surface: "Primary page response",
      target: finalUrl,
      ok: false,
      status: res.status,
      error: `Primary response returned HTTP ${res.status}.`,
      code: WAF_STATUSES.has(res.status) ? "waf_blocked" : "http_error",
    });
  }
  pushProbe(toProbeState("robots", "robots.txt", `${origin}/robots.txt`, robotsProbe));
  pushProbe(toProbeState("sitemap", "sitemap.xml", `${origin}/sitemap.xml`, sitemapProbe));
  pushProbe(toProbeState("ads-txt", "ads.txt", `${origin}/ads.txt`, adsProbe));
  pushProbe(
    toProbeState(
      "security-txt",
      "security.txt",
      `${origin}/.well-known/security.txt`,
      securityTxtProbe
    )
  );
  pushProbe(toProbeState("options", "HTTP methods (OPTIONS)", finalUrl, optionsProbe));
  pushProbe(
    toProbeState(
      "not-found",
      "Unknown-path (404) handling",
      `${origin}/__vexora_404_probe__`,
      notFoundProbe
    )
  );
  if (httpProbe) {
    pushProbe(
      toProbeState("http-redirect", "Plain HTTP redirect", `http://${auditHost}/`, httpProbe)
    );
  }
  if (manifestOutcome?.failure) {
    pushProbe({
      id: "manifest",
      surface: "Web app manifest",
      target: manifestHref ?? "(manifest)",
      ok: false,
      status: manifestOutcome.failure.status,
      error: manifestOutcome.failure.error,
      code: manifestOutcome.failure.code,
    });
  }
  if (isHttps && (!tlsInfo || !tlsInfo.ok)) {
    const tlsError = tlsInfo?.error ?? "TLS handshake did not complete.";
    // An untrusted/self-signed certificate is a real result (the TLS checks
    // fail). Only a handshake that could not be inspected is a blind spot.
    if (
      !tlsInfo ||
      /timed?\s*out|timeout|could not be resolved|no certificate returned|socket|econn|network/i.test(
        tlsError
      )
    ) {
      pushProbe({
        id: "tls",
        surface: "TLS handshake & certificate",
        target: auditHost,
        ok: false,
        status: 0,
        error: tlsError,
        code: /timed?\s*out|timeout/i.test(tlsError) ? "timeout" : "tls_error",
      });
    }
  }
  const failedLinkProbes = linkChecks.filter(
    (result) =>
      Boolean(result.error) ||
      result.status === 0 ||
      blockedStatuses.has(result.status) ||
      Boolean(statusFailureCode(result.status))
  );
  if (failedLinkProbes.length > 0) {
    const first = failedLinkProbes[0];
    pushProbe({
      id: "links",
      surface: "Outbound link probes",
      target: `${failedLinkProbes.length} of ${linkChecks.length} links`,
      ok: false,
      status: first.status,
      error: first.error ?? `Probe was blocked or failed with HTTP ${first.status}.`,
      code: first.error
        ? first.code ?? "probe_failed"
        : statusFailureCode(first.status) ?? "waf_blocked",
    });
  }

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
    probeStates,
    htmlTruncated: res.truncated,
    redirects: res.redirects ?? [],
    httpProbeStatus: httpProbe?.status,
    linksFoundCount: linkUrls.length,
  };

  const categories = evaluateCategories(signals);
  const confidence = buildConfidenceLedger(categories, signals);
  const contradictions = detectContradictions(signals);
  const base: AuditResult = {
    requestedUrl: rawUrl,
    finalUrl,
    hostname: auditHost,
    fetchedAt: new Date().toISOString(),
    responseTimeMs,
    overallScore: overallScoreFor(categories),
    categories,
    fixes: priorityFixes(categories, finalUrl),
    confidence,
    contradictions,
  };
  const guarded = applyHonestyGuard(base);
  return attachSnapshot(guarded, options.previousSnapshot ?? null);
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
