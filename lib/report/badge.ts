// Client-safe badge helpers. Token signing and verification live in
// `./badge-token`, which uses Node's crypto and must stay server-side.

/** Clamp a shared score into the 0–10 range used by the badge image. */
export function normaliseBadgeScore(value: string | null): number {
  if (value === null || value.trim() === "") return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(10, Math.round(parsed * 10) / 10));
}

export function badgeColor(score: number): string {
  if (score >= 8) return "#34D399";
  if (score >= 5) return "#F0B429";
  return "#FB7185";
}

/** Human label for the signed badge tier (internal plan keys stay intact). */
export function badgeTierLabel(tier: string): string {
  if (tier === "growth") return "Standard";
  if (tier === "pro") return "Pro";
  return "Free";
}
