import type { AuditResult } from "@/lib/audit/types";

/**
 * Public share card payload.
 *
 * The report snapshot travels in the URL fragment, so sharing needs no database
 * and no public write endpoint. A fragment is never sent to the server, which
 * also keeps the link out of server logs. Only scores, category names and the
 * top fixes are included — not full page HTML or credentials.
 */

export interface SharedReport {
  v: 1;
  u: string;
  h: string;
  s: number;
  d: string;
  c: { i: string; t: string; s: number }[];
  f: { t: string; r: string }[];
}

export function toSharePayload(result: AuditResult): SharedReport {
  return {
    v: 1,
    u: result.finalUrl,
    h: result.hostname,
    s: Math.round(result.overallScore * 10) / 10,
    d: result.fetchedAt,
    c: result.categories
      .filter((category) => category.score >= 0)
      .slice(0, 24)
      .map((category) => ({
        i: category.id,
        t: category.title.length > 40 ? category.title.slice(0, 37) + "..." : category.title,
        s: Math.round(category.score * 10) / 10,
      })),
    f: result.fixes.slice(0, 3).map((fix) => ({
      t: fix.title.length > 80 ? fix.title.slice(0, 77) + "..." : fix.title,
      r: fix.recommendation.length > 180 ? fix.recommendation.slice(0, 177) + "..." : fix.recommendation,
    })),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalised = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalised + "=".repeat((4 - (normalised.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function encodeShare(payload: SharedReport): string {
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeShare(value: string): SharedReport | null {
  if (!value || value.length > 12_000) return null;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(value));
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (record.v !== 1) return null;
    if (typeof record.h !== "string" || !record.h.trim()) return null;
    if (typeof record.u !== "string") return null;
    if (typeof record.s !== "number" || !Number.isFinite(record.s)) return null;
    if (!Array.isArray(record.c) || !Array.isArray(record.f)) return null;

    const categories = record.c
      .filter(
        (item): item is { i: string; t: string; s: number } =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).i === "string" &&
          typeof (item as Record<string, unknown>).t === "string" &&
          typeof (item as Record<string, unknown>).s === "number"
      )
      .slice(0, 24)
      .map((item) => ({
        i: item.i.slice(0, 40),
        t: item.t.slice(0, 80),
        s: Math.max(0, Math.min(10, Math.round(item.s * 10) / 10)),
      }));

    const fixes = record.f
      .filter(
        (item): item is { t: string; r: string } =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>).t === "string" &&
          typeof (item as Record<string, unknown>).r === "string"
      )
      .slice(0, 3)
      .map((item) => ({ t: item.t.slice(0, 120), r: item.r.slice(0, 240) }));

    return {
      v: 1,
      u: record.u.slice(0, 2_048),
      h: record.h.slice(0, 120),
      s: Math.max(0, Math.min(10, Math.round(record.s * 10) / 10)),
      d: typeof record.d === "string" ? record.d.slice(0, 40) : "",
      c: categories,
      f: fixes,
    };
  } catch {
    return null;
  }
}

export function shareUrl(origin: string, result: AuditResult): string {
  return `${origin}/share#r=${encodeShare(toSharePayload(result))}`;
}

/**
 * Read a shared scorecard snapshot from a URL hash like `#r=<base64url>`.
 * Returns null for missing, malformed or truncated payloads.
 */
export function readShareHash(hash: string): SharedReport | null {
  const raw = hash ?? "";
  const marker = raw.indexOf("#");
  const clean = marker >= 0 ? raw.slice(marker + 1) : raw;
  const match = /(?:^|&)r=([^&]+)/.exec(clean);
  if (!match) return null;
  try {
    return decodeShare(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

export function badgeImageUrl(origin: string, _score: number, token = ""): string {
  // The badge route only trusts the signed token, never a plain score query.
  return `${origin}/api/badge?token=${encodeURIComponent(token)}`;
}

export function markdownBadge(
  origin: string,
  result: AuditResult,
  link: string,
  token = ""
): string {
  return `[![Audited by Vexora: ${result.overallScore.toFixed(1)}/10](${badgeImageUrl(
    origin,
    result.overallScore,
    token
  )})](${link})`;
}

export function htmlBadge(
  origin: string,
  result: AuditResult,
  link: string,
  token = ""
): string {
  return `<a href="${link}"><img src="${badgeImageUrl(
    origin,
    result.overallScore,
    token
  )}" alt="Audited by Vexora: ${result.overallScore.toFixed(1)}/10" height="28"></a>`;
}
