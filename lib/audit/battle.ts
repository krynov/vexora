import type { AuditResult } from "./types";

/**
 * Head-to-head comparison for Competitor VS Battle mode.
 *
 * Both sides come from the same engine, so scores and categories are directly
 * comparable. Categories that could not run on either side are excluded rather
 * than treated as zero, which would unfairly punish a site.
 */

export type BattleWinner = "yours" | "competitor" | "tie";

export interface BattleCategoryRow {
  id: string;
  title: string;
  yours: number;
  competitor: number;
  /** Positive means your site leads in this category. */
  lead: number;
  winner: BattleWinner;
}

export interface BattleSummary {
  winner: BattleWinner;
  /** Absolute overall-score difference, rounded to one decimal. */
  lead: number;
  yourScore: number;
  competitorScore: number;
  categories: BattleCategoryRow[];
  /** Categories where your site leads, biggest lead first. */
  strengths: BattleCategoryRow[];
  /** Categories where the competitor leads, biggest gap first. */
  gaps: BattleCategoryRow[];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function winnerFor(lead: number): BattleWinner {
  if (lead > 0.04) return "yours";
  if (lead < -0.04) return "competitor";
  return "tie";
}

export function buildBattle(yours: AuditResult, competitor: AuditResult): BattleSummary {
  const competitorById = new Map(competitor.categories.map((category) => [category.id, category]));

  const categories: BattleCategoryRow[] = [];
  for (const category of yours.categories) {
    const other = competitorById.get(category.id);
    if (!other || category.score < 0 || other.score < 0) continue;

    const lead = round(category.score - other.score);
    categories.push({
      id: category.id,
      title: category.title,
      yours: category.score,
      competitor: other.score,
      lead,
      winner: winnerFor(lead),
    });
  }

  const overallLead = round(yours.overallScore - competitor.overallScore);

  return {
    winner: winnerFor(overallLead),
    lead: Math.abs(overallLead),
    yourScore: yours.overallScore,
    competitorScore: competitor.overallScore,
    categories,
    strengths: categories
      .filter((category) => category.winner === "yours")
      .sort((a, b) => b.lead - a.lead)
      .slice(0, 3),
    gaps: categories
      .filter((category) => category.winner === "competitor")
      .sort((a, b) => a.lead - b.lead)
      .slice(0, 3),
  };
}
