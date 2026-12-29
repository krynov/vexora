import {
  verifyBadgeToken,
  type BadgeStatus,
  type BadgeTier,
} from "@/lib/report/badge-token";
import { badgeColor } from "@/lib/report/badge";
import type { NextRequest } from "next/server";

const ORIGIN_SCORE = 8.9; // default score when no valid token present

export const runtime = "nodejs";

const WIDTH = 320;
const HEIGHT = 64;

const TIER_LABEL: Record<BadgeTier, string> = {
  free: "Free plan",
  growth: "Standard plan",
  pro: "Pro plan",
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  let score = ORIGIN_SCORE;
  let tier: BadgeTier = "free";
  let status: BadgeStatus = "unverified";

  if (token) {
    const verified = verifyBadgeToken(token);
    if (verified.valid) {
      score = verified.score;
      tier = verified.tier;
      status = verified.status;
    }
  }

  // No valid token: fall back to the origin score and label it unverified. A
  // `score` query param is deliberately ignored so the badge can't be spoofed
  // with arbitrary numbers.
  const colour = badgeColor(score);
  const label = `${score.toFixed(1)}/10`;
  const rightLabel = status === "unverified" ? "Origin score" : TIER_LABEL[tier];
  const aria =
    status === "unverified"
      ? `Vexora origin score: ${label} (unverified)`
      : `Audited by Vexora: ${label} (${TIER_LABEL[tier]})`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="${escapeXml(
    aria
  )}">
  <rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="10" fill="#0A0E14" stroke="#2A3242"/>
  <rect x="0.5" y="0.5" width="8" height="${HEIGHT - 1}" rx="4" fill="${colour}"/>
  <path d="M30 20 L43 46 L56 20" fill="none" stroke="#F0B429" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="70" y="27" fill="#8B93A7" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" font-size="11" font-weight="600" letter-spacing="1.5">AUDITED BY VEXORA</text>
  <text x="70" y="48" fill="#FFFFFF" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" font-size="20" font-weight="700">${label}</text>
  <text x="${WIDTH - 18}" y="40" text-anchor="end" fill="#8B93A7" font-family="ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif" font-size="11">${escapeXml(
    rightLabel
  )}</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
