import crypto from "node:crypto";
import type { AuditResult, CheckStatus, SnapshotDelta, SnapshotDeltaChange } from "./types";

/**
 * Deterministic Snapshot Delta Hashing.
 *
 * The snapshot hash covers only the scored, stable part of an audit: host,
 * overall score, category scores/counts, per-check status, honesty ceiling,
 * and contradiction ids. Timestamps, response times, evidence strings, serials
 * and other observation-only details are excluded so two identical scans hash
 * the same and only real drift (score/status/header changes) creates a diff.
 *
 * This module uses Node's crypto module and must only be imported from server
 * code (engine, history store, tests) — never from client components.
 */

const SNAPSHOT_VERSION = 1;

function round(value: number, digits = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonical(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(",")}}`;
}

function snapshotShape(result: AuditResult): unknown {
  const host = (result.hostname || "").trim().toLowerCase();
  const categories = [...result.categories]
    .map((category) => ({
      id: category.id,
      score: round(category.score),
      passed: category.passed,
      total: category.total,
      items: [...category.items]
        .map((item) => ({ label: item.label, status: item.status }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const contradictions = (result.contradictions ?? [])
    .map((finding) => `${finding.id}:${finding.severity}`)
    .sort();

  const honesty = result.honesty
    ? {
        selfDomain: result.honesty.selfDomain,
        ceiling: result.honesty.ceiling,
        ceilingApplied: result.honesty.ceilingApplied,
        tradeoffs: result.honesty.tradeoffs.map((tradeoff) => tradeoff.id).sort(),
      }
    : null;

  return {
    v: SNAPSHOT_VERSION,
    host,
    score: round(result.overallScore),
    categories,
    contradictions,
    honesty,
  };
}

/** Stable SHA-256 hex digest of the scored snapshot (timestamps ignored). */
export function computeSnapshotHash(result: AuditResult): string {
  return crypto.createHash("sha256").update(canonical(snapshotShape(result))).digest("hex");
}

interface Issue {
  key: string;
  label: string;
  status: CheckStatus;
}

function isIssueStatus(status: CheckStatus): boolean {
  return status === "fail" || status === "warn";
}

function collectIssues(result: AuditResult): Map<string, Issue> {
  const issues = new Map<string, Issue>();
  for (const category of result.categories) {
    for (const item of category.items) {
      if (!isIssueStatus(item.status)) continue;
      const key = `${category.id}:${item.label}`;
      issues.set(key, {
        key,
        label: `${category.title}: ${item.label}`,
        status: item.status,
      });
    }
  }
  return issues;
}

function categoryChanges(current: AuditResult, previous: AuditResult | null): SnapshotDeltaChange[] {
  if (!previous) return [];
  const currentById = new Map(current.categories.map((category) => [category.id, category]));
  const previousById = new Map(previous.categories.map((category) => [category.id, category]));
  const ids = new Set([...currentById.keys(), ...previousById.keys()]);
  const changes: SnapshotDeltaChange[] = [];

  for (const id of ids) {
    const now = currentById.get(id);
    const before = previousById.get(id);
    const nowScore = now ? round(now.score) : -1;
    const beforeScore = before ? round(before.score) : -1;
    if (nowScore === beforeScore) continue;
    changes.push({
      id,
      title: now?.title ?? before?.title ?? id,
      previous: beforeScore,
      current: nowScore,
      delta: round(nowScore - beforeScore),
    });
  }

  return changes.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Compare the current scored snapshot with an earlier audit of the same host.
 * With no earlier audit the delta is an explicit baseline (never fake drift).
 */
export function buildSnapshotDelta(
  current: AuditResult,
  previous: AuditResult | null | undefined
): SnapshotDelta {
  const currentHash = computeSnapshotHash(current);
  if (!previous) {
    return {
      baseline: true,
      changed: false,
      currentHash,
      previousHash: null,
      scoreDelta: 0,
      categoryChanges: [],
      addedIssues: [],
      resolvedIssues: [],
      summary: "Baseline snapshot: no earlier audit of this host is stored yet.",
    };
  }

  const previousHash = computeSnapshotHash(previous);
  const changed = currentHash !== previousHash;
  const scoreDelta = round(current.overallScore - previous.overallScore);
  const changes = categoryChanges(current, previous);

  const currentIssues = collectIssues(current);
  const previousIssues = collectIssues(previous);
  const addedIssues = [...currentIssues.values()]
    .filter((issue) => !previousIssues.has(issue.key))
    .map((issue) => issue.label)
    .sort();
  const resolvedIssues = [...previousIssues.values()]
    .filter((issue) => !currentIssues.has(issue.key))
    .map((issue) => issue.label)
    .sort();

  let summary: string;
  if (!changed) {
    summary = "No drift: the scored snapshot matches the previous audit.";
  } else {
    const sign = scoreDelta > 0 ? "+" : "";
    summary = `Snapshot drift: overall score ${round(previous.overallScore).toFixed(1)} -> ${round(
      current.overallScore
    ).toFixed(1)} (${sign}${scoreDelta.toFixed(1)}); ${addedIssues.length} new issue(s), ${
      resolvedIssues.length
    } resolved, ${changes.length} category score change(s).`;
  }

  return {
    baseline: false,
    changed,
    currentHash,
    previousHash,
    scoreDelta,
    categoryChanges: changes,
    addedIssues,
    resolvedIssues,
    summary,
  };
}

/** Attach the deterministic snapshot hash and delta to an audit result. */
export function attachSnapshot(
  result: AuditResult,
  previous?: AuditResult | null
): AuditResult {
  const snapshotHash = computeSnapshotHash(result);
  const snapshotDelta = buildSnapshotDelta(result, previous);
  return {
    ...result,
    snapshotHash,
    previousSnapshotHash: snapshotDelta.previousHash,
    snapshotDelta,
  };
}
