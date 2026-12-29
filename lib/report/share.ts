import type { AuditResult } from "@/lib/audit/types";
import { normaliseTrackingIdFormat } from "./tracking-shared";

/**
 * Public share card payload.
 *
 * The report snapshot travels in the URL fragment, so sharing needs no database
 * and no public write endpoint. A fragment is never sent to the server, which
 * also keeps the link out of server logs. Only scores, category names and the
 * top fixes are included — not full page HTML or credentials.
 */

/**
 * Compact snapshot delta carried in a shared scorecard. Only counts, flags,
 * the score movement and a short summary travel — never raw audit evidence.
 */
export interface SharedDelta {
  /** 1 when there was no earlier audit to compare against. */
  b: 0 | 1;
  /** 1 when the deterministic snapshot hash differs from the previous one. */
  c: 0 | 1;
  /** Overall score movement (current minus previous), 0 for a baseline. */
  sd: number;
  /** New warn/fail checks since the previous audit. */
  ad: number;
  /** Earlier warn/fail checks that no longer appear. */
  rs: number;
  /** One-line drift summary. */
  s: string;
}

export interface SharedReport {
  v: 1;
  u: string;
  h: string;
  s: number;
  d: string;
  c: { i: string; t: string; s: number }[];
  f: { t: string; r: string }[];
  /** Deterministic scored-snapshot hash (SHA-256 hex). */
  sh?: string;
  /** Snapshot hash of the audit this one was compared with, or null. */
  ph?: string | null;
  /** Compact drift summary against the previous audit of the same host. */
  dt?: SharedDelta;
}

const SNAPSHOT_HASH_PATTERN = /^[0-9a-f]{64}$/;

function compactDelta(delta: SharedDelta): SharedDelta {
  return {
    b: delta.b,
    c: delta.c,
    sd: Math.max(-10, Math.min(10, Math.round(delta.sd * 10) / 10)),
    ad: Math.max(0, Math.min(999, Math.trunc(delta.ad))),
    rs: Math.max(0, Math.min(999, Math.trunc(delta.rs))),
    s: delta.s.slice(0, 180),
  };
}

function parseSharedDelta(value: unknown): SharedDelta | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.b !== 0 && record.b !== 1) return null;
  if (record.c !== 0 && record.c !== 1) return null;
  if (typeof record.sd !== "number" || !Number.isFinite(record.sd)) return null;
  if (typeof record.ad !== "number" || !Number.isFinite(record.ad)) return null;
  if (typeof record.rs !== "number" || !Number.isFinite(record.rs)) return null;
  return compactDelta({
    b: record.b,
    c: record.c,
    sd: record.sd,
    ad: record.ad,
    rs: record.rs,
    s: typeof record.s === "string" ? record.s : "",
  });
}

export function toSharePayload(result: AuditResult): SharedReport {
  const payload: SharedReport = {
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

  // Snapshot metadata is additive: older results without hashes/deltas produce
  // the exact same payload shape as before.
  const hash = result.snapshotHash ?? result.snapshotDelta?.currentHash;
  if (hash && SNAPSHOT_HASH_PATTERN.test(hash)) payload.sh = hash;
  if (result.snapshotDelta) {
    payload.dt = compactDelta({
      b: result.snapshotDelta.baseline ? 1 : 0,
      c: result.snapshotDelta.changed ? 1 : 0,
      sd: result.snapshotDelta.scoreDelta,
      ad: result.snapshotDelta.addedIssues.length,
      rs: result.snapshotDelta.resolvedIssues.length,
      s: result.snapshotDelta.summary,
    });
    const previous = result.previousSnapshotHash ?? result.snapshotDelta.previousHash;
    if (typeof previous === "string" && SNAPSHOT_HASH_PATTERN.test(previous)) {
      payload.ph = previous;
    } else if (payload.dt.b === 1) {
      payload.ph = null;
    }
  }
  return payload;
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

    const parsedPayload: SharedReport = {
      v: 1,
      u: record.u.slice(0, 2_048),
      h: record.h.slice(0, 120),
      s: Math.max(0, Math.min(10, Math.round(record.s * 10) / 10)),
      d: typeof record.d === "string" ? record.d.slice(0, 40) : "",
      c: categories,
      f: fixes,
    };

    if (typeof record.sh === "string") {
      const hash = record.sh.toLowerCase();
      if (SNAPSHOT_HASH_PATTERN.test(hash)) parsedPayload.sh = hash;
    }
    const delta = parseSharedDelta(record.dt);
    if (delta) {
      parsedPayload.dt = delta;
      if (typeof record.ph === "string" && SNAPSHOT_HASH_PATTERN.test(record.ph.toLowerCase())) {
        parsedPayload.ph = record.ph.toLowerCase();
      } else if (record.ph === null && delta.b === 1) {
        parsedPayload.ph = null;
      }
    }
    return parsedPayload;
  } catch {
    return null;
  }
}

export function shareUrl(origin: string, result: AuditResult, trackingId?: string | null): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const base = `${cleanOrigin}/share`;
  const query =
    typeof trackingId === "string" && /^vx_[0-9a-f]{36}$/.test(trackingId)
      ? `?tid=${encodeURIComponent(trackingId)}`
      : "";
  return `${base}${query}#r=${encodeShare(toSharePayload(result))}`;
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

/**
 * Pull a tracking ID out of a share-page location string (`?tid=vx_...`,
 * with or without a leading origin/path). Malformed IDs return null.
 */
export function readShareTrackingId(value: string): string | null {
  const raw = value ?? "";
  const queryStart = raw.indexOf("?");
  if (queryStart < 0) return null;
  const query = raw.slice(queryStart + 1).split("#")[0] ?? "";
  const match = /(?:^|&)tid=([^&]+)/.exec(query);
  if (!match) return null;
  try {
    return normaliseTrackingIdFormat(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

/** Origin-relative URL that resolves a tracking ID to its shared scorecard. */
export function shareLookupHref(trackingId: string): string {
  return `/share?tid=${encodeURIComponent(trackingId)}`;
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
