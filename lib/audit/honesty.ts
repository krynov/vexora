import type { AuditResult, HonestyGuard, HonestyTradeoff } from "./types";

/**
 * Honesty Ceiling / Realism Guard.
 *
 * Vexora audits its own deployment with the same engine as any other site,
 * but a self-scan is not an independent review. To keep the report honest the
 * self-domain score is capped below 10/10 and the architectural trade-offs are
 * always listed — they are findings, not dismissible notices.
 */

export const HONESTY_CEILING = 9.1;

const DEFAULT_SELF_DOMAINS = ["vexora-audit.vercel.app"] as const;

const SELF_DOMAIN_TRADEOFFS: readonly HonestyTradeoff[] = [
  {
    id: "self-scan-not-independent",
    title: "A self-audit is not independent assurance",
    detail:
      "Vexora is scanning its own deployment with the same automated checks it offers visitors. An external penetration test and independent code review are still required before treating this score as third-party assurance, so the overall score is capped at 9.1/10.",
    scope: "architectural",
    dismissible: false,
  },
  {
    id: "single-vantage-point",
    title: "One server-side vantage point cannot see every visitor's network",
    detail:
      "Results come from a single serverless fetch, DNS lookup and TLS handshake. Regional CDN edges, ISP filtering, carrier-grade NAT and real-user Core Web Vitals from field data can differ from what this probe observes.",
    scope: "operational",
    dismissible: false,
  },
  {
    id: "primary-document-only",
    title: "Live checks cover the primary response, not authenticated flows",
    detail:
      "Only the public HTML response, its headers and a capped sample of linked URLs are inspected. Account-only pages, API authorization paths, payment flows and browser-rendered client state are outside this scan's blind spots.",
    scope: "architectural",
    dismissible: false,
  },
  {
    id: "edge-runtime-tradeoffs",
    title: "Edge delivery and anti-abuse controls trade visibility for safety",
    detail:
      "WAF challenges, bot mitigation, rate limits, caching and serverless execution limits protect the service but can block or truncate automated probes. Those gaps lower confidence instead of being scored as pass or silently ignored.",
    scope: "operational",
    dismissible: false,
  },
];

function bareHost(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  } catch {
    return trimmed.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  }
}

/** Self-domains are the built-in deployment host plus VEXORA_SELF_DOMAINS. */
export function configuredSelfDomains(envValue = process.env.VEXORA_SELF_DOMAINS): string[] {
  const configured = (envValue ?? "")
    .split(/[,\s]+/)
    .map(bareHost)
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_SELF_DOMAINS, ...configured].map(bareHost).filter(Boolean)));
}

export function isSelfDomain(hostname: string, envValue = process.env.VEXORA_SELF_DOMAINS): boolean {
  const host = bareHost(hostname);
  if (!host) return false;
  return configuredSelfDomains(envValue).some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
}

function hostFromUrl(value: string | undefined): string {
  if (!value) return "";
  try {
    return new URL(value).hostname;
  } catch {
    return bareHost(value);
  }
}

/** Apply the score ceiling and attach the non-dismissible trade-off findings. */
export function applyHonestyGuard(
  result: AuditResult,
  envValue = process.env.VEXORA_SELF_DOMAINS
): AuditResult {
  const selfDomain =
    isSelfDomain(result.hostname, envValue) ||
    isSelfDomain(hostFromUrl(result.finalUrl), envValue) ||
    isSelfDomain(hostFromUrl(result.requestedUrl), envValue);

  const scannedScore = Math.round(Math.max(0, Math.min(10, result.overallScore)) * 10) / 10;
  const finalScore = selfDomain
    ? Math.round(Math.min(scannedScore, HONESTY_CEILING) * 10) / 10
    : scannedScore;
  const ceilingApplied = selfDomain && scannedScore > HONESTY_CEILING;

  const honesty: HonestyGuard = {
    selfDomain,
    ceiling: selfDomain ? HONESTY_CEILING : 10,
    ceilingApplied,
    scannedScore,
    finalScore,
    tradeoffs: selfDomain
      ? SELF_DOMAIN_TRADEOFFS.map((tradeoff) => ({ ...tradeoff }))
      : [],
  };

  return {
    ...result,
    overallScore: finalScore,
    honesty,
  };
}
