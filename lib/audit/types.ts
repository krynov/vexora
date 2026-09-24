// Shared types for the audit engine and the results UI.

export type CheckStatus = "pass" | "warn" | "fail" | "skipped";

export interface CheckItem {
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface AuditCategory {
  id: string;
  title: string;
  description: string;
  score: number; // 0–10, or -1 when the whole category couldn't run
  passed: number;
  total: number;
  items: CheckItem[];
}

export interface PriorityFix {
  categoryId: string;
  categoryLabel: string;
  title: string;
  evidence: string;
  recommendation: string;
  diff?: string;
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
}