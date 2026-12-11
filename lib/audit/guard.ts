import dns from "node:dns/promises";
import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * The audit engine fetches whatever URL a visitor submits. Without a guard,
 * that lets anyone use Vexora to probe internal services (SSRF): localhost,
 * cloud metadata endpoints, private network ranges. We resolve the hostname
 * first and refuse any address that is not publicly routable.
 *
 * Redirects are re-validated by the safe fetcher, and the resolved address is
 * pinned for the actual socket connect so a DNS rebinding answer cannot swap
 * a public IP for a private one between validation and fetch.
 */

const MAX_URL_LENGTH = 2048;
const ALLOWED_PORTS = new Set(["", "80", "443"]);

/** Raised when a target is rejected because it could reach a non-public network. */
export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.google",
  "instance-data",
]);

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".home.arpa",
  ".lan",
  ".intranet",
  ".corp",
];

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // "this network"
  if (a === 10) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0) return true; // reserved / TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 6to4 relay anycast
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

/** Extract the IPv4 address embedded in an IPv4-mapped/compatible IPv6 form. */
function embeddedIPv4(lower: string): string | null {
  const dotted = lower.match(/^::(?:ffff:)?(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (dotted) return dotted[1];

  const hex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }
  return null;
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();

  if (lower === "::" || lower === "::1") return true; // unspecified + loopback
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7 ULA
  if (/^fe[89ab]/.test(lower)) return true; // fe80::/10 link-local
  if (/^fe[c-f]/.test(lower)) return true; // fec0::/10 deprecated site-local
  if (lower.startsWith("ff")) return true; // ff00::/8 multicast
  if (lower.startsWith("2002:")) return true; // 2002::/16 6to4 embeds IPv4
  if (lower.startsWith("2001:0:") || lower.startsWith("2001::")) return true; // Teredo
  if (lower.startsWith("2001:db8:")) return true; // documentation
  if (lower.startsWith("64:ff9b:")) return true; // NAT64 can map to private IPv4

  // IPv4-compatible (::/96) addresses are deprecated but some stacks still
  // interpret the low 32 bits as IPv4. Block everything in that prefix except
  // the explicit ::ffff: mapped form handled below.
  if (lower.startsWith("::") && !lower.startsWith("::ffff:")) return true;

  const mapped = embeddedIPv4(lower);
  if (mapped) return isPrivateIPv4(mapped);

  // Anything under ::ffff: that is not the exact 2-group mapped shape is an
  // IPv4-translated/reserved form. Treat it as non-public.
  if (lower.startsWith("::ffff:")) {
    if (!/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(lower)) return true;
  }

  return false;
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIPv4(address);
  if (version === 6) return isPrivateIPv6(address);
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const bare = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (!bare) return true;
  if (BLOCKED_HOSTNAMES.has(bare)) return true;
  return BLOCKED_SUFFIXES.some((suffix) => bare.endsWith(suffix));
}

/**
 * Parse and validate a user-supplied target without doing DNS. Everything
 * that can be judged from the string alone (protocol, credentials, port,
 * obvious private hostnames/IPs) is rejected here.
 */
export function parsePublicUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a website URL to audit.");
  if (trimmed.length > MAX_URL_LENGTH) throw new Error("That URL is too long to audit.");

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    throw new Error("Only http and https URLs can be audited.");
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error("Enter a valid website URL, for example https://example.com.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be audited.");
  }
  if (url.username || url.password) {
    throw new Error("URLs that contain credentials can't be audited.");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new Error("Only standard web ports (80 and 443) can be audited.");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new Error("Enter a valid website URL.");

  if (isBlockedHostname(hostname)) {
    throw new BlockedUrlError("That host can't be audited. Use a public website URL.");
  }

  const bare = hostname.replace(/^\[|\]$/g, "");
  if (isIP(bare) && isPrivateAddress(bare)) {
    throw new BlockedUrlError("That address is on a private network, so it can't be audited.");
  }

  return url;
}

export interface PublicAddress {
  address: string;
  family: number;
}

/**
 * Resolve a hostname and return only public addresses. This is the value the
 * fetcher pins for the socket connect, so a second DNS answer cannot redirect
 * the request into a private network (DNS rebinding).
 */
export async function resolvePublicAddresses(hostname: string): Promise<PublicAddress[]> {
  const bare = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  const literal = isIP(bare);
  if (literal) {
    if (isPrivateAddress(bare)) {
      throw new BlockedUrlError("That address is on a private network, so it can't be audited.");
    }
    return [{ address: bare, family: literal }];
  }

  let records: PublicAddress[];
  try {
    records = await dns.lookup(bare, { all: true, verbatim: true });
  } catch {
    throw new Error("That host could not be resolved.");
  }

  if (!records || records.length === 0) {
    throw new Error("That host could not be resolved.");
  }
  if (records.some((record) => isPrivateAddress(record.address))) {
    throw new BlockedUrlError("That host resolves to a private address, so it can't be audited.");
  }
  return records;
}

/**
 * Validates a user-supplied audit target and returns the URL the engine should
 * use. Throws a user-facing Error when the target is not safe to fetch.
 *
 * Unresolvable hosts are allowed through so the report can show the DNS
 * failure; the safe fetcher resolves again and pins the address before any
 * connection is opened.
 */
export async function assertPublicHttpUrl(input: string): Promise<string> {
  const url = parsePublicUrl(input);
  try {
    await resolvePublicAddresses(url.hostname);
  } catch (error) {
    if (error instanceof BlockedUrlError) throw error;
    // Unresolvable hosts are fine here: the audit reports the DNS failure.
  }
  return url.toString();
}

function normalizeIp(value: string): string | null {
  let candidate = value.trim();
  if (!candidate) return null;

  if (candidate.startsWith("[")) {
    const end = candidate.indexOf("]");
    if (end > 0) candidate = candidate.slice(1, end);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.indexOf(":"));
  }

  return isIP(candidate) ? candidate.toLowerCase() : null;
}

function lastValidIp(header: string | null): string | null {
  if (!header) return null;
  const parts = header.split(",");
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const ip = normalizeIp(parts[i]);
    if (ip) return ip;
  }
  return null;
}

/**
 * Derive a stable rate-limit key from proxy headers.
 *
 * Only values that parse as an IP are accepted, so a client cannot rotate an
 * arbitrary string to get a fresh bucket. We only trust platform headers that
 * the edge sets itself; `cf-connecting-ip` is ignored because any client can
 * send it. The right-most forwarded hop is used because the left-most value is
 * user-controlled.
 */
export function clientKeyFromHeaders(
  headers: Headers,
  options: { vercel?: boolean } = {}
): string {
  const onVercel = options.vercel ?? Boolean(process.env.VERCEL);
  // `x-forwarded-for` is appended by the edge, so its right-most hop is the
  // address the platform actually saw. Platform-specific headers come next;
  // `x-real-ip` is only a last resort because some hosts pass it through.
  const order = onVercel
    ? ["x-forwarded-for", "x-vercel-forwarded-for", "x-real-ip"]
    : ["x-forwarded-for", "x-real-ip"];

  for (const name of order) {
    const ip = lastValidIp(headers.get(name));
    if (ip) return ip;
  }
  return "unknown";
}

/** Fixed-window in-memory limiter (used when Upstash isn't configured). */
const buckets = new Map<string, { count: number; resetAt: number }>();

type DistributedLimiter = {
  limit: (key: string) => Promise<{ success: boolean; reset: number; remaining: number }>;
};

/** One Upstash limiter per configured budget, keyed by "limit:windowMs". */
const distributedLimiters = new Map<string, DistributedLimiter | null>();

/**
 * Optional distributed limiter. Vercel runs several serverless instances and
 * each has its own memory, so a per-instance counter can be bypassed by
 * landing on a cold instance. Set UPSTASH_REDIS_REST_URL/TOKEN in production
 * to enforce one shared budget across every instance.
 *
 * The minute and day budgets are different, so each one gets its own limiter;
 * sharing a single fixed limiter made the daily cap behave like the minute cap.
 */
function getDistributedLimiter(limit: number, windowMs: number): DistributedLimiter | null {
  const key = `${limit}:${windowMs}`;
  const cached = distributedLimiters.get(key);
  if (cached !== undefined) return cached;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    distributedLimiters.set(key, null);
    return null;
  }

  try {
    const limiter = new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(limit, `${Math.max(1, Math.ceil(windowMs / 1000))} s`),
      prefix: "vexora:audit",
    });
    distributedLimiters.set(key, limiter);
    return limiter;
  } catch {
    distributedLimiters.set(key, null);
    return null;
  }
}

/**
 * Keep the fallback bucket map bounded even if many distinct keys arrive. The
 * previous version only deleted expired entries; a burst of fresh keys could
 * grow the map without limit.
 */
function pruneBuckets(now: number): void {
  if (buckets.size <= 5_000) return;
  for (const [bucketKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(bucketKey);
  }
  if (buckets.size <= 5_000) return;

  const excess = buckets.size - 4_500;
  let removed = 0;
  for (const bucketKey of buckets.keys()) {
    buckets.delete(bucketKey);
    removed += 1;
    if (removed >= excess) break;
  }
}

export async function rateLimit(
  key: string,
  limit = 10,
  windowMs = 60_000
): Promise<{ allowed: boolean; retryAfter: number; remaining: number }> {
  const distributed = getDistributedLimiter(limit, windowMs);
  if (distributed) {
    try {
      const result = await distributed.limit(key);
      return {
        allowed: result.success,
        retryAfter: Math.max(0, Math.ceil((result.reset - Date.now()) / 1000)),
        remaining: result.remaining,
      };
    } catch {
      // Redis hiccup: fall through to the local limiter rather than failing open.
    }
  }

  const now = Date.now();
  pruneBuckets(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0, remaining: limit - 1 };
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfter: Math.ceil((bucket.resetAt - now) / 1000),
      remaining: 0,
    };
  }
  bucket.count += 1;
  return { allowed: true, retryAfter: 0, remaining: limit - bucket.count };
}
