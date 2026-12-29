import type { AuditCategory, CheckItem } from "../types";
import type { CatalogCategory, Signals } from "./shared";
import { assessCheckConfidence, confidenceLevel } from "../confidence";
import { seo, performance, social, mobile } from "./web";
import { securityHeaders, tls, emailAuth, dnsSecurity, serverHardening } from "./security";
import { htmlStructure, accessibility, thirdParty, imageOptimization, brokenLinks } from "./assets";
import { trustSignals, monetization, privacy, caching } from "./trust";
import { contentQuality, structuredData } from "./content";

/**
 * The 20 categories shown in the report and on /what-we-check.
 *
 * Order matters: the result grid renders two columns, so these are arranged in
 * pairs that read well side by side (10 rows, 10 cards per column). Every
 * category intentionally carries exactly 20 checks.
 */
export const CHECK_CATALOG: CatalogCategory[] = [
  seo,
  securityHeaders,
  tls,
  performance,
  accessibility,
  emailAuth,
  dnsSecurity,
  serverHardening,
  social,
  mobile,
  htmlStructure,
  thirdParty,
  imageOptimization,
  brokenLinks,
  trustSignals,
  structuredData,
  monetization,
  contentQuality,
  privacy,
  caching,
];

export const CHECKS_PER_CATEGORY = 20;
export const CATEGORY_COUNT = 20;

// Fail fast during the build if a category ever drifts from the promised shape.
for (const category of CHECK_CATALOG) {
  if (category.checks.length !== CHECKS_PER_CATEGORY) {
    throw new Error(
      `Check catalog drift: "${category.title}" has ${category.checks.length} checks, expected ${CHECKS_PER_CATEGORY}.`
    );
  }
}
if (CHECK_CATALOG.length !== CATEGORY_COUNT) {
  throw new Error(`Check catalog drift: ${CHECK_CATALOG.length} categories, expected ${CATEGORY_COUNT}.`);
}

/** Weights keep security and accessibility slightly above cosmetic polish. */
const CATEGORY_WEIGHTS: Record<string, number> = {
  "security-headers": 1.5,
  tls: 1.5,
  accessibility: 1.25,
  performance: 1.2,
  seo: 1.1,
  "email-auth": 1.1,
  privacy: 1.1,
  "dns-security": 1.05,
};

export function categoryWeight(id: string): number {
  return CATEGORY_WEIGHTS[id] ?? 1;
}

export function scoreCategory(
  spec: CatalogCategory,
  items: CheckItem[]
): AuditCategory {
  const scored = items.filter((item) => item.status !== "skipped");
  const passed = scored.filter((item) => item.status === "pass").length;
  const total = scored.length;
  // Confidence-weighted points: a pass based on an unverified/partial signal
  // contributes less than a full point, so uncertain evidence can never
  // inflate a category score. With verified signals this reduces to the
  // original pass=1 / warn=0.5 scoring.
  const points = scored.reduce((sum, item) => {
    const confidence = confidenceWeight(item.confidence);
    if (item.status === "pass") return sum + confidence;
    if (item.status === "warn") return sum + 0.5 * confidence;
    return sum;
  }, 0);
  const confidence = total
    ? Math.round(
        (scored.reduce((sum, item) => sum + confidenceWeight(item.confidence), 0) / total) * 100
      ) / 100
    : 1;
  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    score: total === 0 ? -1 : Math.round((points / total) * 100) / 10,
    passed,
    total,
    items,
    confidence,
  };
}

function confidenceWeight(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

/** Run every check, never letting one bad probe take down the report. */
export function evaluateCategories(signals: Signals): AuditCategory[] {
  return CHECK_CATALOG.map((spec) => {
    const items: CheckItem[] = spec.checks.map((check) => {
      const assessment = assessCheckConfidence(spec.id, check.label, signals);
      try {
        const result = check.run(signals);
        const override =
          typeof result.confidence === "number" && Number.isFinite(result.confidence)
            ? Math.max(0, Math.min(1, result.confidence))
            : 1;
        const finalConfidence = Math.min(assessment.confidence, override);
        const note = result.confidenceNote ?? (finalConfidence < 1 ? assessment.note : undefined);
        return {
          label: check.label,
          status: result.status,
          detail: result.detail,
          confidence: Math.round(finalConfidence * 100) / 100,
          confidenceLevel: confidenceLevel(finalConfidence),
          ...(note ? { confidenceNote: note } : {}),
        };
      } catch (error) {
        return {
          label: check.label,
          status: "skipped",
          detail: `Check could not run: ${error instanceof Error ? error.message : "unknown error"}`,
          confidence: 0,
          confidenceLevel: "unverified",
          confidenceNote: "The check threw before it could evaluate the observed signals.",
        };
      }
    });
    return scoreCategory(spec, items);
  });
}

export type {
  CatalogCategory,
  CatalogCheck,
  Signals,
  DnsInfo,
  LinkProbe,
  ManifestInfo,
  TlsInfo,
  ProbeState,
  RedirectHop,
} from "./shared";
