import type {
  BlindSpot,
  CheckItem,
  ConfidenceEntry,
  ConfidenceLedger,
  ConfidenceLevel,
  ProbeFailureCode,
  ProbeState,
} from "./types";
import type { Signals } from "./checks/shared";

/**
 * Blind-Spot & Confidence Ledger.
 *
 * Every check runs against whatever the live probe actually observed. When a
 * probe was blocked, timed out, redirected in a loop or the document was cut
 * off at the size cap, the checks that depend on it are still reported — but
 * with reduced confidence. Low-confidence passes contribute less than a full
 * point to the category score, so an uncertain signal can never inflate a
 * score, and the ledger spells out exactly which surfaces were not verified.
 */

export const VERIFIED_THRESHOLD = 0.85;
export const PARTIAL_THRESHOLD = 0.5;

export function confidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= VERIFIED_THRESHOLD) return "verified";
  if (confidence >= PARTIAL_THRESHOLD) return "partial";
  return "unverified";
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

interface CheckTarget {
  categoryId: string;
  label?: string;
  match?: RegExp;
  exclude?: RegExp;
}

interface ProbeRule {
  checks: CheckTarget[];
  confidence: number;
  note: (probe: ProbeState) => string;
}

function describeProbeReason(probe: ProbeState): string {
  const status = probe.status ? ` (HTTP ${probe.status})` : "";
  switch (probe.code) {
    case "waf_blocked":
      return `WAF or bot protection blocked the automated probe${status}.`;
    case "timeout":
      return `The probe timed out before receiving a response${status}.`;
    case "redirect_loop":
      return `The probe hit a redirect loop or too many redirects${status}.`;
    case "tls_error":
      return `The TLS handshake could not be inspected${status}.`;
    case "truncated":
      return `The response was cut off at the size cap${status}.`;
    default:
      return probe.error
        ? `The probe failed: ${probe.error}${status}.`
        : `The probe did not complete${status}.`;
  }
}

function impactText(kind: BlindSpot["kind"], surface: string): string {
  switch (kind) {
    case "waf_blocked":
      return `${surface} could not be verified because bot protection answered instead of the site.`;
    case "timeout":
      return `${surface} could not be verified before the probe timeout.`;
    case "redirect_loop":
      return `${surface} could not be verified because the redirect chain never settled.`;
    case "tls_error":
      return `${surface} could not be verified because the TLS handshake was unavailable.`;
    case "truncated":
      return `${surface} was only partially inspected, so missing evidence is not proof of absence.`;
    default:
      return `${surface} did not complete, so dependent checks are treated as uncertain rather than passing.`;
  }
}

function blindSpotKind(code: ProbeFailureCode | undefined): BlindSpot["kind"] {
  switch (code) {
    case "waf_blocked":
      return "waf_blocked";
    case "timeout":
      return "timeout";
    case "redirect_loop":
      return "redirect_loop";
    case "tls_error":
      return "tls_error";
    default:
      return "probe_failed";
  }
}

function matchesTarget(categoryId: string, label: string, target: CheckTarget): boolean {
  if (target.categoryId !== "*" && target.categoryId !== categoryId) return false;
  if (target.exclude && target.exclude.test(label)) return false;
  if (target.label) return label === target.label;
  if (target.match) return target.match.test(label);
  return true;
}

const PROBE_RULES: Record<string, ProbeRule> = {
  "main-document": {
    // A WAF/challenge response is not the site: every header, HTML and
    // content observation made against it is unverified.
    checks: [{ categoryId: "*" }],
    confidence: 0.3,
    note: (probe) =>
      `${describeProbeReason(probe)} The checks ran against the challenge response, not the real page.`,
  },
  robots: {
    checks: [
      { categoryId: "seo", label: "robots.txt" },
      { categoryId: "trust-signals", label: "robots.txt" },
    ],
    confidence: 0.3,
    note: (probe) =>
      `${describeProbeReason(probe)} We cannot tell whether robots.txt exists or is merely blocked.`,
  },
  sitemap: {
    checks: [{ categoryId: "seo", label: "sitemap.xml" }],
    confidence: 0.3,
    note: (probe) =>
      `${describeProbeReason(probe)} We cannot tell whether /sitemap.xml exists or is merely blocked.`,
  },
  "ads-txt": {
    checks: [{ categoryId: "monetization", match: /^ads\.txt/ }],
    confidence: 0.35,
    note: (probe) =>
      `${describeProbeReason(probe)} ads.txt presence and records could not be confirmed.`,
  },
  "security-txt": {
    checks: [
      { categoryId: "server-hardening", label: "security.txt" },
      { categoryId: "trust-signals", label: "Security disclosure link" },
    ],
    confidence: 0.4,
    note: (probe) =>
      `${describeProbeReason(probe)} security.txt could not be checked, so its absence is unconfirmed.`,
  },
  manifest: {
    checks: [{ categoryId: "mobile", match: /^(Manifest|Web app manifest)/ }],
    confidence: 0.45,
    note: (probe) =>
      `${describeProbeReason(probe)} The linked web-app manifest could not be parsed.`,
  },
  options: {
    checks: [
      { categoryId: "server-hardening", match: /Risky HTTP methods|TRACE method|PUT\/DELETE methods/ },
    ],
    confidence: 0.35,
    note: (probe) =>
      `${describeProbeReason(probe)} Advertised HTTP methods could not be verified.`,
  },
  "not-found": {
    checks: [{ categoryId: "server-hardening", label: "404 handling" }],
    confidence: 0.35,
    note: (probe) =>
      `${describeProbeReason(probe)} Unknown-path handling could not be verified.`,
  },
  "http-redirect": {
    checks: [{ categoryId: "tls", match: /HTTPS redirect/i }],
    confidence: 0.35,
    note: (probe) =>
      `${describeProbeReason(probe)} The plain-HTTP redirect probe could not be confirmed.`,
  },
  tls: {
    checks: [
      {
        categoryId: "tls",
        exclude: /Served over HTTPS|HTTPS redirect/i,
      },
    ],
    confidence: 0.4,
    note: (probe) =>
      `${describeProbeReason(probe)} Certificate and protocol checks are based on an incomplete handshake.`,
  },
  links: {
    checks: [
      { categoryId: "broken-links", label: "Broken links" },
      { categoryId: "broken-links", label: "Blocked links" },
    ],
    confidence: 0.5,
    note: (probe) =>
      `${describeProbeReason(probe)} Some outbound links could not be probed, so link results are partial.`,
  },
};

const TRUNCATED_EXCLUDED_CATEGORIES = new Set(["tls", "email-auth", "dns-security"]);

function affectedChecksFor(probeId: string): string[] {
  const rule = PROBE_RULES[probeId];
  if (!rule) return [];
  const targets: string[] = [];
  for (const target of rule.checks) {
    if (target.label) targets.push(`${target.categoryId}:${target.label}`);
    else targets.push(target.categoryId);
  }
  return targets;
}

/** Turn failed/limited probe states into explicit unverified surfaces. */
export function deriveBlindSpots(signals: Signals): BlindSpot[] {
  const spots: BlindSpot[] = [];
  const seen = new Set<string>();

  for (const probe of signals.probeStates ?? []) {
    if (probe.ok) continue;
    const id = `probe:${probe.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const kind = blindSpotKind(probe.code);
    const reason = describeProbeReason(probe);
    spots.push({
      id,
      kind,
      surface: probe.surface,
      reason,
      impact: impactText(kind, probe.surface),
      affectedChecks: affectedChecksFor(probe.id),
    });
  }

  if (signals.htmlTruncated && !seen.has("probe:main-document")) {
    seen.add("probe:main-document");
    spots.push({
      id: "probe:html-truncated",
      kind: "truncated",
      surface: "HTML document",
      reason: "The response body hit the 2 MB scan cap and was truncated before parsing.",
      impact:
        "Document, metadata and content checks only saw the first part of the page; missing findings may simply be beyond the cap.",
      affectedChecks: ["*"],
    });
  }

  const linksFound = signals.linksFoundCount;
  if (typeof linksFound === "number" && linksFound > signals.links.length) {
    spots.push({
      id: "links-sample",
      kind: "truncated",
      surface: "Outbound link probes",
      reason: `Only the first ${signals.links.length} of ${linksFound} links on the page were probed.`,
      impact:
        "Broken-link and blocked-link results cover a sample of links, not every link on the page.",
      affectedChecks: ["broken-links:Broken links", "broken-links:Blocked links"],
    });
  }

  return spots;
}

export interface ConfidenceAssessment {
  confidence: number;
  level: ConfidenceLevel;
  note?: string;
}

/** Per-check confidence assessment derived from the observed probe states. */
export function assessCheckConfidence(
  categoryId: string,
  label: string,
  signals: Signals
): ConfidenceAssessment {
  let confidence = 1;
  let note: string | undefined;

  const apply = (value: number, reason: string) => {
    const next = clampConfidence(value);
    if (next < confidence) {
      confidence = next;
      note = reason;
    } else if (next === confidence && !note) {
      note = reason;
    }
  };

  for (const probe of signals.probeStates ?? []) {
    if (probe.ok) continue;
    const rule = PROBE_RULES[probe.id];
    if (!rule) continue;
    if (!rule.checks.some((target) => matchesTarget(categoryId, label, target))) continue;
    apply(rule.confidence, rule.note(probe));
  }

  if (signals.htmlTruncated && !TRUNCATED_EXCLUDED_CATEGORIES.has(categoryId)) {
    apply(
      0.6,
      "HTML was truncated at the 2 MB cap, so this check saw only part of the document."
    );
  }

  const linksFound = signals.linksFoundCount;
  if (
    categoryId === "broken-links" &&
    (label === "Broken links" || label === "Blocked links") &&
    typeof linksFound === "number" &&
    linksFound > signals.links.length
  ) {
    apply(
      0.7,
      `Only the first ${signals.links.length} of ${linksFound} links on the page were probed.`
    );
  }

  return {
    confidence: clampConfidence(confidence),
    level: confidenceLevel(confidence),
    note: confidence < 1 ? note : undefined,
  };
}

/** Aggregate per-check confidence and unverified surfaces into a ledger. */
export function buildConfidenceLedger(
  categories: { id: string; items: CheckItem[] }[],
  signals: Signals
): ConfidenceLedger {
  const entries: ConfidenceEntry[] = [];

  for (const category of categories) {
    for (const item of category.items) {
      if (item.status === "skipped") continue;
      const confidence = clampConfidence(item.confidence ?? 1);
      const level = item.confidenceLevel ?? confidenceLevel(confidence);
      entries.push({
        categoryId: category.id,
        check: item.label,
        status: item.status,
        confidence,
        level,
        ...(item.confidenceNote ? { note: item.confidenceNote } : {}),
      });
    }
  }

  const total = entries.length;
  const verified = entries.filter((entry) => entry.level === "verified").length;
  const partial = entries.filter((entry) => entry.level === "partial").length;
  const unverified = entries.filter((entry) => entry.level === "unverified").length;
  const overall = total
    ? clampConfidence(entries.reduce((sum, entry) => sum + entry.confidence, 0) / total)
    : 1;

  return {
    overall,
    level: confidenceLevel(overall),
    verified,
    partial,
    unverified,
    total,
    entries,
    blindSpots: deriveBlindSpots(signals),
  };
}
