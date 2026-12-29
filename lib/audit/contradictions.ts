import type { ContradictionFinding } from "./types";
import type { Signals } from "./checks/shared";

/**
 * HTTP / TLS / caching Contradiction Detector.
 *
 * Individual checks grade each header or hop in isolation. This detector looks
 * across them for configurations that cancel each other out: cache directives
 * that tell caches both "never store" and "store for an hour", HSTS/CSP
 * pairings that weaken each other, cross-origin redirects that strip the
 * referrer policy the page claims to send, or HSTS advertised without a working
 * HTTPS transport. Findings are deterministic and independent of the category
 * scores.
 */

const HSTS_RECOMMENDED_MAX_AGE = 15_552_000; // 180 days
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const STRIPPING_REFERRER_POLICIES = new Set(["no-referrer", "same-origin"]);
const RECOGNISED_REFERRER_POLICIES = new Set([
  "no-referrer",
  "no-referrer-when-downgrade",
  "origin",
  "origin-when-cross-origin",
  "same-origin",
  "strict-origin",
  "strict-origin-when-cross-origin",
  "unsafe-url",
]);

/**
 * Referrer-Policy is a fallback list: the browser uses the last recognised
 * policy in the comma-separated value.
 */
function effectiveReferrerPolicy(raw: string | undefined): string {
  const tokens = (raw ?? "")
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    if (RECOGNISED_REFERRER_POLICIES.has(tokens[index])) return tokens[index];
  }
  return "";
}

type CacheDirectives = Record<string, string | true>;

function parseCacheControl(raw: string): CacheDirectives {
  const directives: CacheDirectives = {};
  for (const part of raw.split(",")) {
    const token = part.trim();
    if (!token) continue;
    const equals = token.indexOf("=");
    if (equals === -1) {
      directives[token.toLowerCase()] = true;
      continue;
    }
    const name = token.slice(0, equals).trim().toLowerCase();
    const value = token
      .slice(equals + 1)
      .trim()
      .replace(/^"|"$/g, "");
    if (name) directives[name] = value;
  }
  return directives;
}

function seconds(directives: CacheDirectives, name: string): number | null {
  const value = directives[name];
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasFreshness(directives: CacheDirectives): boolean {
  return (
    Boolean(directives.public) ||
    (seconds(directives, "max-age") ?? 0) > 0 ||
    (seconds(directives, "s-maxage") ?? 0) > 0 ||
    (seconds(directives, "stale-while-revalidate") ?? 0) > 0 ||
    (seconds(directives, "stale-if-error") ?? 0) > 0 ||
    Boolean(directives.immutable)
  );
}

interface HstsInfo {
  present: boolean;
  raw: string;
  maxAge: number | null;
  includeSubDomains: boolean;
}

function parseHsts(raw: string): HstsInfo {
  const maxAgeMatch = /(?:^|;)\s*max-age\s*=\s*"?(\d+)"?/i.exec(raw);
  return {
    present: raw.trim().length > 0,
    raw: raw.trim(),
    maxAge: maxAgeMatch ? Number(maxAgeMatch[1]) : null,
    includeSubDomains: /(?:^|;)\s*includeSubDomains\b/i.test(raw),
  };
}

function cspDirectives(raw: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of raw.split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const name = tokens[0].toLowerCase();
    if (!directives.has(name)) directives.set(name, tokens.slice(1));
  }
  return directives;
}

function hasWeakScriptInline(csp: string): { weak: boolean; directive: string } {
  const directives = cspDirectives(csp);
  const tokens =
    directives.get("script-src") ??
    directives.get("script-src-elem") ??
    directives.get("default-src");
  if (!tokens) return { weak: false, directive: "" };
  const lowered = tokens.map((token) => token.toLowerCase());
  const hasUnsafeInline = lowered.includes("'unsafe-inline'") || lowered.includes("unsafe-inline");
  if (!hasUnsafeInline) return { weak: false, directive: "" };
  const hasModernGuard = lowered.some(
    (token) =>
      token === "'strict-dynamic'" ||
      token.startsWith("'nonce-") ||
      token.startsWith("'sha256-") ||
      token.startsWith("'sha384-") ||
      token.startsWith("'sha512-")
  );
  // With a nonce/hash or strict-dynamic, modern browsers ignore unsafe-inline
  // (it only remains as a legacy fallback), so that is not a contradiction.
  return { weak: !hasModernGuard, directive: tokens.join(" ") };
}

function headerOf(signals: Signals, name: string): string {
  return (signals.headers.get(name) ?? "").trim();
}

export function detectContradictions(signals: Signals, now = Date.now()): ContradictionFinding[] {
  const findings: ContradictionFinding[] = [];
  const cacheRaw = headerOf(signals, "cache-control");
  const cache = parseCacheControl(cacheRaw);
  const pragma = headerOf(signals, "pragma");
  const expiresRaw = headerOf(signals, "expires");
  const hsts = parseHsts(headerOf(signals, "strict-transport-security"));
  const csp = headerOf(signals, "content-security-policy");

  // ---------- caching contradictions ----------
  if (cache["no-store"]) {
    const reuseFlags: string[] = [];
    if (cache.public) reuseFlags.push("public");
    const maxAge = seconds(cache, "max-age");
    if (maxAge !== null && maxAge > 0) reuseFlags.push(`max-age=${maxAge}`);
    const sMaxAge = seconds(cache, "s-maxage");
    if (sMaxAge !== null && sMaxAge > 0) reuseFlags.push(`s-maxage=${sMaxAge}`);
    if (cache.immutable) reuseFlags.push("immutable");
    if (reuseFlags.length > 0) {
      findings.push({
        id: "cache:no-store-with-reuse",
        kind: "caching",
        severity: "fail",
        title: "Cache-Control forbids storage and allows reuse at the same time",
        detail: `no-store is paired with ${reuseFlags.join(", ")}. Caches receive opposite instructions and some may store the response anyway.`,
        evidence: [`Cache-Control: ${cacheRaw}`, `Conflicting directives: no-store + ${reuseFlags.join(", ")}`],
      });
    }
  }

  if (cache["no-cache"] && cache.immutable) {
    findings.push({
      id: "cache:no-cache-immutable",
      kind: "caching",
      severity: "fail",
      title: "Cache-Control is both no-cache and immutable",
      detail:
        "no-cache requires revalidation before reuse, while immutable tells caches the response never changes. Browsers cannot honour both.",
      evidence: [`Cache-Control: ${cacheRaw}`],
    });
  }

  if (cache.private && cache.public) {
    findings.push({
      id: "cache:private-and-public",
      kind: "caching",
      severity: "fail",
      title: "Cache-Control is marked both private and public",
      detail:
        "private restricts storage to the browser, public allows shared caches. The response has no single storage rule.",
      evidence: [`Cache-Control: ${cacheRaw}`],
    });
  } else if (cache.private && (seconds(cache, "s-maxage") ?? 0) > 0) {
    findings.push({
      id: "cache:private-with-s-maxage",
      kind: "caching",
      severity: "warn",
      title: "Private response advertises a shared-cache lifetime",
      detail:
        "private keeps the response out of shared caches, so s-maxage on the same response is ignored at best and misleading at worst.",
      evidence: [
        `Cache-Control: ${cacheRaw}`,
        `s-maxage: ${String(cache["s-maxage"])}`,
      ],
    });
  }

  if (seconds(cache, "max-age") === 0 && cache.immutable) {
    findings.push({
      id: "cache:max-age-zero-immutable",
      kind: "caching",
      severity: "warn",
      title: "Cache-Control sets max-age=0 alongside immutable",
      detail:
        "immutable removes revalidation for fresh responses, but max-age=0 makes every response stale immediately.",
      evidence: [`Cache-Control: ${cacheRaw}`],
    });
  }

  if (/no-cache/i.test(pragma) && hasFreshness(cache) && !cache["no-cache"]) {
    findings.push({
      id: "cache:pragma-conflict",
      kind: "caching",
      severity: "warn",
      title: "Pragma: no-cache contradicts a cacheable Cache-Control",
      detail:
        "Legacy HTTP/1.0 intermediaries still read Pragma, so they may treat the response as uncacheable while Cache-Control allows caching.",
      evidence: [`Pragma: ${pragma}`, `Cache-Control: ${cacheRaw}`],
    });
  }

  if (expiresRaw && (cache["no-store"] || cache["no-cache"])) {
    const expiresAt = Date.parse(expiresRaw);
    if (Number.isFinite(expiresAt) && expiresAt > now) {
      findings.push({
        id: "cache:expires-conflict",
        kind: "caching",
        severity: "warn",
        title: "Expires advertises a future lifetime while Cache-Control forbids reuse",
        detail: `Expires is in the future (${expiresRaw}) while Cache-Control says ${cache["no-store"] ? "no-store" : "no-cache"}.`,
        evidence: [`Expires: ${expiresRaw}`, `Cache-Control: ${cacheRaw}`],
      });
    }
  }

  // ---------- HSTS / CSP pairings ----------
  if (csp && !hsts.present && signals.isHttps) {
    findings.push({
      id: "hsts_csp:csp-without-hsts",
      kind: "hsts_csp",
      severity: "warn",
      title: "Content-Security-Policy is sent without HSTS",
      detail:
        "CSP hardens the page once it loads over HTTPS, but without Strict-Transport-Security the first request can still be downgraded to plain HTTP.",
      evidence: [`Content-Security-Policy: ${csp.slice(0, 240)}`, "Strict-Transport-Security: missing"],
    });
  }

  if (hsts.present && !csp) {
    findings.push({
      id: "hsts_csp:hsts-without-csp",
      kind: "hsts_csp",
      severity: "warn",
      title: "HSTS is enabled without a Content-Security-Policy",
      detail:
        "Transport is pinned to HTTPS, but the page still has no CSP layer to constrain injected scripts and framing.",
      evidence: [`Strict-Transport-Security: ${hsts.raw}`, "Content-Security-Policy: missing"],
    });
  }

  if (hsts.present && csp) {
    if (hsts.maxAge === null || hsts.maxAge < HSTS_RECOMMENDED_MAX_AGE) {
      findings.push({
        id: "hsts_csp:short-hsts-with-csp",
        kind: "hsts_csp",
        severity: "warn",
        title: "HSTS max-age is shorter than 180 days alongside a CSP",
        detail: `CSP protects a page load, but HSTS max-age ${
          hsts.maxAge === null ? "is missing" : `is only ${hsts.maxAge}s`
        } — below the 15552000s (180 day) baseline browsers expect before preload.`,
        evidence: [`Strict-Transport-Security: ${hsts.raw}`, `Content-Security-Policy: ${csp.slice(0, 240)}`],
      });
    }
    if (!hsts.includeSubDomains) {
      findings.push({
        id: "hsts_csp:hsts-missing-include-subdomains",
        kind: "hsts_csp",
        severity: "warn",
        title: "HSTS omits includeSubDomains alongside a site-wide CSP",
        detail:
          "Subdomains can still be reached over plain HTTP, leaving a downgrade path that the CSP on the primary host does not cover.",
        evidence: [`Strict-Transport-Security: ${hsts.raw}`],
      });
    }
    const weak = hasWeakScriptInline(csp);
    if (weak.weak) {
      findings.push({
        id: "hsts_csp:csp-unsafe-inline",
        kind: "hsts_csp",
        severity: "fail",
        title: "CSP allows unsafe-inline script execution without a nonce or hash",
        detail:
          "The policy's script directive includes 'unsafe-inline' without a nonce, hash or strict-dynamic, so it does not meaningfully constrain script injection.",
        evidence: [`Content-Security-Policy: ${csp.slice(0, 300)}`, `Script directive: ${weak.directive}`],
      });
    }
  }

  // ---------- referrer-stripping redirects ----------
  const strippedHops = (signals.redirects ?? []).filter((hop) => {
    const policy = effectiveReferrerPolicy(hop.referrerPolicy);
    if (!STRIPPING_REFERRER_POLICIES.has(policy)) return false;
    try {
      const from = new URL(hop.url);
      const to = new URL(hop.location, hop.url);
      return from.origin !== to.origin;
    } catch {
      return false;
    }
  });
  if (strippedHops.length > 0) {
    findings.push({
      id: "referrer_redirect:cross-origin-stripped",
      kind: "referrer_redirect",
      severity: "warn",
      title: "A cross-origin redirect strips the referrer",
      detail: `${strippedHops.length} redirect hop(s) send a referrer-stripping policy before leaving the origin, so the destination cannot see where the visit came from even if the final page advertises a different Referrer-Policy.`,
      evidence: strippedHops.slice(0, 4).flatMap((hop) => [
        `${hop.status} ${hop.url} -> ${hop.location}`,
        `Referrer-Policy: ${hop.referrerPolicy}`,
      ]),
    });
  }

  // ---------- transport / TLS contradictions ----------
  if (hsts.present && !signals.isHttps) {
    findings.push({
      id: "transport:hsts-over-http",
      kind: "transport",
      severity: "warn",
      title: "Strict-Transport-Security is sent over plain HTTP",
      detail:
        "Browsers ignore HSTS headers delivered over HTTP, so the header cannot force HTTPS from this response.",
      evidence: [`Strict-Transport-Security: ${hsts.raw}`, `Final URL: ${signals.finalUrl}`],
    });
  }

  if (
    hsts.present &&
    signals.isHttps &&
    typeof signals.httpProbeStatus === "number" &&
    signals.httpProbeStatus >= 200 &&
    signals.httpProbeStatus < 400 &&
    !REDIRECT_STATUSES.has(signals.httpProbeStatus) &&
    !signals.httpToHttps
  ) {
    findings.push({
      id: "transport:hsts-without-http-redirect",
      kind: "transport",
      severity: "warn",
      title: "HSTS is advertised but plain HTTP did not redirect to HTTPS",
      detail: `HSTS only applies after a successful HTTPS visit; the plain HTTP probe returned ${signals.httpProbeStatus} without redirecting, so first-time visitors are not upgraded.`,
      evidence: [`Strict-Transport-Security: ${hsts.raw}`, `HTTP probe status: ${signals.httpProbeStatus}`],
    });
  }

  const tls = signals.tls;
  if (tls && signals.isHttps && !tls.ok && hsts.present) {
    findings.push({
      id: "tls:hsts-with-untrusted-certificate",
      kind: "tls",
      severity: "fail",
      title: "HSTS is sent but the TLS certificate could not be trusted",
      detail: `The handshake reported "${tls.error ?? "certificate not trusted"}". Pinning visitors to HTTPS while the certificate fails makes the error persistent instead of graceful.`,
      evidence: [
        `Strict-Transport-Security: ${hsts.raw}`,
        `TLS error: ${tls.error ?? "unknown"}`,
      ],
    });
  }

  if (
    tls &&
    tls.ok &&
    tls.protocol &&
    !/^TLSv1\.[23]$/i.test(tls.protocol.trim()) &&
    (hsts.present || Boolean(csp))
  ) {
    findings.push({
      id: "tls:legacy-protocol-with-security-headers",
      kind: "tls",
      severity: "warn",
      title: "Legacy TLS protocol is paired with modern security headers",
      detail: `The connection negotiated ${tls.protocol}, which is deprecated, while the response advertises HSTS/CSP as if transport were modern.`,
      evidence: [`TLS protocol: ${tls.protocol}`, ...(hsts.present ? [`Strict-Transport-Security: ${hsts.raw}`] : []), ...(csp ? [`Content-Security-Policy: ${csp.slice(0, 200)}`] : [])],
    });
  }

  return findings;
}
