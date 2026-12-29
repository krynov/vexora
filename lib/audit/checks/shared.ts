/**
 * Shared types + tiny helpers for the 20-category check catalog.
 *
 * This module is intentionally free of Node-only imports so the public
 * "What we check" page can read the catalog without bundling the audit engine.
 * The engine parses the target once and hands the checks a plain `Signals`
 * object; every check then reads only real values collected from the wire.
 */

import type { CheckStatus, ProbeState, RedirectHop } from "../types";

export type { ProbeState, RedirectHop } from "../types";

export interface EvalResult {
  status: CheckStatus;
  detail: string;
  /** Optional check-specific confidence override (0–1). */
  confidence?: number;
  confidenceNote?: string;
}

export interface CatalogCheck {
  /** Row label shown in reports and on the public check list. */
  label: string;
  /** One-line explanation of why this check matters. */
  hint: string;
  run: (s: Signals) => EvalResult;
}

export interface CatalogCategory {
  id: string;
  title: string;
  description: string;
  checks: CatalogCheck[];
}

export interface ManifestInfo {
  ok: boolean;
  name?: string;
  shortName?: string;
  startUrl?: string;
  display?: string;
  iconCount?: number;
  has192?: boolean;
  has512?: boolean;
  themeColor?: string;
  backgroundColor?: string;
}

export interface TlsInfo {
  ok: boolean;
  validTo?: string;
  validFrom?: string;
  issuer?: string;
  subject?: string;
  sans?: string[];
  protocol?: string;
  cipher?: string;
  chainLength?: number;
  selfSigned?: boolean;
  serial?: string;
  error?: string;
}

export interface DnsInfo {
  /** Registrable domain used for zone-level records (NS, SOA, SPF, DMARC). */
  zone: string;
  /** Domain that carries the email policy — usually the zone apex. */
  emailDomain: string;
  resolvable: boolean;
  a: string[];
  aaaa: string[];
  apexResolves: boolean;
  mx: { exchange: string; priority: number }[];
  ns: string[];
  soa: boolean;
  wwwResolves: boolean;
  txt: string[];
  caa: { issue?: string; iodef?: string }[];
  spf?: string;
  dmarc?: string;
  dmarcPolicy?: string;
  dmarcRua?: boolean;
  dmarcPct?: string;
  spfAll?: string;
  spfIncludes: number;
  spfLookups: number;
  dkim: Record<string, string | undefined>;
  mtaSts?: string;
  tlsRpt?: string;
  bimi?: string;
}

export interface LinkProbe {
  href: string;
  internal: boolean;
  external: boolean;
  ok: boolean;
  status: number;
  blocked: boolean;
}

export interface Signals {
  requestedUrl: string;
  finalUrl: string;
  origin: string;
  hostname: string;
  isHttps: boolean;
  status: number;
  html: string;
  text: string;
  // Cheerio's overloads reject the loosely typed node callbacks used across the
  // catalog; keep the escape hatch explicit and local to this field.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  $: any;
  headers: Headers;
  responseTimeMs: number;
  htmlBytes: number;
  robots: string | null;
  sitemapOk: boolean;
  adsTxt: string | null;
  securityTxt: string | null;
  llmsTxtOk: boolean;
  llmsFullOk: boolean;
  aiTxtOk: boolean;
  manifest: ManifestInfo | null;
  dns: DnsInfo;
  tls: TlsInfo | null;
  httpToHttps: boolean;
  allowMethods: string;
  notFoundStatus: number;
  links: LinkProbe[];
  cookies: string[];
  /** Surfaces that failed or were blocked while collecting evidence. */
  probeStates?: ProbeState[];
  /** True when HTML was cut off at the body cap before parsing. */
  htmlTruncated?: boolean;
  /** Redirect hops followed for the main page request. */
  redirects?: RedirectHop[];
  /** Status observed when probing plain HTTP (when the target is HTTPS). */
  httpProbeStatus?: number;
  /** Total outbound links found on the page (links[] is a capped sample). */
  linksFoundCount?: number;
}

export const pass = (detail: string): EvalResult => ({ status: "pass", detail });
export const warn = (detail: string): EvalResult => ({ status: "warn", detail });
export const fail = (detail: string): EvalResult => ({ status: "fail", detail });
export const skip = (detail: string): EvalResult => ({ status: "skipped", detail });

export function has(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

export function present(
  value: string | null | undefined,
  missingDetail: string,
  missing: CheckStatus = "warn",
  passDetail?: string
): EvalResult {
  if (has(value)) return pass(passDetail ?? String(value).trim());
  return { status: missing, detail: missingDetail };
}

export function header(s: Signals, name: string): string {
  return (s.headers.get(name) ?? "").trim();
}

export function meta(s: Signals, name: string): string {
  return (s.$(`meta[name="${name}"]`).attr("content") ?? "").trim();
}

export function prop(s: Signals, name: string): string {
  return (s.$(`meta[property="${name}"]`).attr("content") ?? "").trim();
}

export function count(s: Signals, selector: string): number {
  return s.$(selector).length;
}

export function headingLevels(s: Signals): number[] {
  const levels: number[] = [];
  s.$("h1, h2, h3, h4, h5, h6").each((_: number, el: unknown) => {
    const tag = String(s.$(el).prop("tagName") ?? "").toLowerCase();
    const level = Number(tag.slice(1));
    if (level >= 1 && level <= 6) levels.push(level);
  });
  return levels;
}

export function headingOrderIssue(levels: number[]): string | null {
  let previous = 0;
  for (const level of levels) {
    if (previous > 0 && level > previous + 1) {
      return `h${previous} is followed by h${level}`;
    }
    previous = level;
  }
  return null;
}

export function parseCsp(value: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of value.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [name, ...rest] = trimmed.split(/\s+/);
    if (name) out[name.toLowerCase()] = rest.join(" ");
  }
  return out;
}

export function daysUntil(date: string | undefined): number | null {
  if (!date) return null;
  const time = Date.parse(date);
  if (Number.isNaN(time)) return null;
  return (time - Date.now()) / 86_400_000;
}

export function bytesLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((part / total) * 100);
}

export function daysBetween(a: string | undefined, b: string | undefined): number | null {
  if (!a || !b) return null;
  const start = Date.parse(a);
  const end = Date.parse(b);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return (end - start) / 86_400_000;
}

/** Flesch reading ease for plain body text (higher is easier). */
export function fleschReadingEase(text: string): number | null {
  const words = text.match(/[A-Za-z']+/g) ?? [];
  if (words.length < 30) return null;
  const sentences = Math.max(1, (text.match(/[.!?]+/g) ?? []).length);
  const syllables = words.reduce((sum, word) => sum + syllableCount(word), 0);
  const score =
    206.835 - 1.015 * (words.length / sentences) - 84.6 * (syllables / words.length);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function syllableCount(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean) return 1;
  const groups = clean.match(/[aeiouy]+/g)?.length ?? 1;
  const silent = clean.endsWith("e") && groups > 1 ? 1 : 0;
  return Math.max(1, groups - silent);
}

/** Extract all internal/external anchor hrefs resolved against the final URL. */
export function anchorHrefs(s: Signals): { href: string; internal: boolean; external: boolean }[] {
  const out: { href: string; internal: boolean; external: boolean }[] = [];
  s.$("a[href]").each((_: number, el: unknown) => {
    const raw = String(s.$(el).attr("href") ?? "").trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
    if (raw.startsWith("javascript:")) return;
    let resolved: URL;
    try {
      resolved = new URL(raw, s.finalUrl);
    } catch {
      return;
    }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
    const internal = resolved.hostname === s.hostname;
    out.push({ href: resolved.toString(), internal, external: !internal });
  });
  return out;
}

export function securityTxtField(body: string | null, field: string): string | null {
  if (!body) return null;
  const line = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.toLowerCase().startsWith(`${field.toLowerCase()}:`));
  return line ? line.slice(line.indexOf(":") + 1).trim() : null;
}
