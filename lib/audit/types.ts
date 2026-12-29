// Shared types for the audit engine and the results UI.

export type CheckStatus = "pass" | "warn" | "fail" | "skipped";

export type ConfidenceLevel = "verified" | "partial" | "unverified";

export interface CheckItem {
  label: string;
  status: CheckStatus;
  detail: string;
  /** 0–1 confidence for this individual observation. */
  confidence?: number;
  confidenceLevel?: ConfidenceLevel;
  /** Short explanation when confidence is below 1. */
  confidenceNote?: string;
}

export interface AuditCategory {
  id: string;
  title: string;
  description: string;
  score: number; // 0–10, or -1 when the whole category couldn't run
  passed: number;
  total: number;
  items: CheckItem[];
  /** Average confidence across the checks that actually ran. */
  confidence?: number;
}

export interface PriorityFix {
  categoryId: string;
  categoryLabel: string;
  title: string;
  evidence: string;
  recommendation: string;
  diff?: string;
}

export type ProbeFailureCode =
  | "waf_blocked"
  | "timeout"
  | "redirect_loop"
  | "http_error"
  | "tls_error"
  | "probe_failed"
  | "truncated"
  | "unreachable";

export interface ProbeState {
  id: string;
  surface: string;
  target: string;
  ok: boolean;
  status: number;
  error?: string;
  code?: ProbeFailureCode;
}

export interface RedirectHop {
  url: string;
  status: number;
  location: string;
  /** Referrer-Policy advertised by the redirecting response itself. */
  referrerPolicy?: string;
}

export type HonestyScope = "operational" | "architectural";

export interface HonestyTradeoff {
  id: string;
  title: string;
  detail: string;
  scope: HonestyScope;
  dismissible: false;
}

export interface HonestyGuard {
  selfDomain: boolean;
  /** Maximum this guard will allow for a self-domain audit. */
  ceiling: number;
  ceilingApplied: boolean;
  scannedScore: number;
  finalScore: number;
  tradeoffs: HonestyTradeoff[];
}

export interface ConfidenceEntry {
  categoryId: string;
  check: string;
  status: CheckStatus;
  confidence: number;
  level: ConfidenceLevel;
  note?: string;
}

export type BlindSpotKind =
  | "waf_blocked"
  | "timeout"
  | "redirect_loop"
  | "probe_failed"
  | "truncated"
  | "tls_error";

export interface BlindSpot {
  id: string;
  kind: BlindSpotKind;
  surface: string;
  reason: string;
  impact: string;
  affectedChecks: string[];
}

export interface ConfidenceLedger {
  /** Average confidence across scored checks, 0–1. */
  overall: number;
  level: ConfidenceLevel;
  verified: number;
  partial: number;
  unverified: number;
  total: number;
  entries: ConfidenceEntry[];
  blindSpots: BlindSpot[];
}

export type ContradictionKind =
  | "caching"
  | "hsts_csp"
  | "referrer_redirect"
  | "transport"
  | "tls";

export interface ContradictionFinding {
  id: string;
  kind: ContradictionKind;
  severity: "warn" | "fail";
  title: string;
  detail: string;
  evidence: string[];
}

export interface SnapshotDeltaChange {
  id: string;
  title: string;
  previous: number;
  current: number;
  delta: number;
}

export interface SnapshotDelta {
  baseline: boolean;
  changed: boolean;
  currentHash: string;
  previousHash: string | null;
  scoreDelta: number;
  categoryChanges: SnapshotDeltaChange[];
  addedIssues: string[];
  resolvedIssues: string[];
  summary: string;
}

export interface AuditResult {
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  fetchedAt: string;
  responseTimeMs: number;
  overallScore: number;
  categories: AuditCategory[];
  fixes: PriorityFix[];
  /** Deterministic hash of the scored snapshot (ignores timestamps). */
  snapshotHash?: string;
  previousSnapshotHash?: string | null;
  snapshotDelta?: SnapshotDelta;
  honesty?: HonestyGuard;
  confidence?: ConfidenceLedger;
  contradictions?: ContradictionFinding[];
}
