import type { AuditResult } from "./types";

/**
 * Compact, list-friendly view of an audit.
 *
 * The dashboard lists many audits, so we keep the heavy `result` (all ~400
 * checks plus fix diffs) in a separate Firestore document and only load it when
 * someone opens a single report.
 */
export interface AuditSummary {
  id: string;
  url: string;
  hostname: string;
  fetchedAt: string;
  createdAt: number;
  overallScore: number;
  source: "app" | "api";
  fixCount: number;
  failCount: number;
  warnCount: number;
  categories: { id: string; title: string; score: number }[];
}

export type AuditSource = "app" | "api";

export function countIssues(result: AuditResult): { fail: number; warn: number } {
  let fail = 0;
  let warn = 0;
  for (const category of result.categories) {
    for (const item of category.items) {
      if (item.status === "fail") fail += 1;
      else if (item.status === "warn") warn += 1;
    }
  }
  return { fail, warn };
}

export function summariseAudit(
  id: string,
  result: AuditResult,
  source: AuditSource,
  createdAt = Date.now()
): AuditSummary {
  const { fail, warn } = countIssues(result);
  return {
    id,
    url: result.finalUrl,
    hostname: result.hostname,
    fetchedAt: result.fetchedAt,
    createdAt,
    overallScore: result.overallScore,
    source,
    fixCount: result.fixes.length,
    failCount: fail,
    warnCount: warn,
    categories: result.categories.map((category) => ({
      id: category.id,
      title: category.title,
      score: category.score,
    })),
  };
}
