import dns from "node:dns/promises";
import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * The audit engine fetches whatever URL a visitor submits. Without a guard,
 * that lets anyone use Vexora to probe internal services (SSRF): localhost,
 * cloud metadata endpoints, private network ranges. We resolve the hostname
 * first and refuse any address that is not publicly routable.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
]);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7
  if (/^fe[89ab]/.test(lower)) return true; // fe80::/10
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  return false;
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIPv4(address);
  if (version === 6) return isPrivateIPv6(address);
  return true;
}

/**
 * Validates a user-supplied audit target and returns the URL the engine should
 * use. Throws a user-facing Error when the target is not safe to fetch.
 */
export async function assertPublicHttpUrl(input: string): Promise<string> {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a website URL to audit.");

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

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new Error("Enter a valid website URL.");

  const bare = hostname.replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(bare) || bare.endsWith(".local") || bare.endsWith(".internal")) {
    throw new Error("That host can't be audited. Use a public website URL.");
  }

  if (isIP(bare)) {
    if (isPrivateAddress(bare)) {
      throw new Error("That address is on a private network, so it can't be audited.");
    }
    return url.toString();
  }

  // Resolve the name and reject if any returned address is private. If DNS
  // fails we let the audit continue so the report can show the DNS error.
  try {
    const records = await dns.lookup(bare, { all: true, verbatim: true });
    if (records.some((record) => isPrivateAddress(record.address))) {
      throw new Error("That host resolves to a private address, so it can't be audited.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("private address")) throw error;
    // Unresolvable hosts are fine: the audit reports the DNS failure.
  }

  return url.toString();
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
  if (buckets.size > 5_000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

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
