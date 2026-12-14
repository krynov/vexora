import type { AuditCategory, CheckItem } from "../types";
import type { CatalogCategory, Signals } from "./shared";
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

function scoreCategory(
  spec: CatalogCategory,
  items: CheckItem[]
): AuditCategory {
  const scored = items.filter((item) => item.status !== "skipped");
  const passed = scored.filter((item) => item.status === "pass").length;
  const total = scored.length;
  const points = scored.reduce((sum, item) => {
    if (item.status === "pass") return sum + 1;
    if (item.status === "warn") return sum + 0.5;
    return sum;
  }, 0);
  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    score: total === 0 ? -1 : Math.round((points / total) * 100) / 10,
    passed,
    total,
    items,
  };
}

/** Run every check, never letting one bad probe take down the report. */
export function evaluateCategories(signals: Signals): AuditCategory[] {
  return CHECK_CATALOG.map((spec) => {
    const items: CheckItem[] = spec.checks.map((check) => {
      try {
        const result = check.run(signals);
        return { label: check.label, status: result.status, detail: result.detail };
      } catch (error) {
        return {
          label: check.label,
          status: "skipped",
          detail: `Check could not run: ${error instanceof Error ? error.message : "unknown error"}`,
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
} from "./shared";
