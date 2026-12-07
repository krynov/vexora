import dns from "node:dns/promises";
import { isIP } from "node:net";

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

/** Simple fixed-window limiter. Per-instance and best-effort only. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(
  key: string,
  limit = 10,
  windowMs = 60_000
): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (buckets.size > 5_000) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfter: 0 };
}
