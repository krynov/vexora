import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { Transform } from "node:stream";
import zlib from "node:zlib";
import {
  BlockedUrlError,
  parsePublicUrl,
  resolvePublicAddresses,
  type PublicAddress,
} from "./guard";
import type { RedirectHop } from "./types";

/**
 * Fetch a user-supplied URL safely.
 *
 * The audit engine follows links found on the target page, so every outbound
 * request has to go through the same checks:
 *   - only http/https on ports 80/443 (parsePublicUrl)
 *   - every hostname resolves to public addresses only
 *   - the resolved address is pinned for the socket connect (DNS rebinding)
 *   - redirects are followed manually, one validated hop at a time
 *   - the response body is capped and the request has a hard timeout
 */

const USER_AGENT = "VexoraAuditBot/1.0 (+https://vexora.app/bot)";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2_000_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

export interface SafeFetchOptions {
  method?: "GET" | "HEAD" | "OPTIONS";
  timeoutMs?: number;
  /** Hard cap across every redirect hop, so a slow site can't hold a function. */
  totalTimeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
  /** Read and return the response body. Probes should set this to false. */
  readBody?: boolean;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  headers: Headers;
  finalUrl: string;
  text: string | null;
  truncated: boolean;
  /** Redirect hops followed before the final response, in order. */
  redirects: RedirectHop[];
}

type Lookup = NonNullable<http.RequestOptions["lookup"]>;

/** Return only the address that was validated, ignoring later DNS answers. */
function pinnedLookup(pinned: PublicAddress): Lookup {
  return ((_hostname, options, callback) => {
    if (options.all) {
      callback(null, [{ address: pinned.address, family: pinned.family }]);
      return;
    }
    callback(null, pinned.address, pinned.family);
  }) as Lookup;
}

function decoderFor(encoding: string): Transform | null {
  const value = encoding.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!value || value === "identity") return null;
  if (value === "gzip" || value === "x-gzip") return zlib.createGunzip();
  if (value === "deflate") return zlib.createInflate();
  if (value === "br") return zlib.createBrotliDecompress();
  return null;
}

/**
 * Collect an async stream of bytes up to `maxBytes`, then stop. Reads the
 * decompressed body so a tiny gzip bomb cannot expand without limit.
 */
export async function readCapped(
  stream: AsyncIterable<Buffer | string | Uint8Array>,
  maxBytes: number,
  onTruncate?: () => void
): Promise<{ text: string; truncated: boolean }> {
  const chunks: Buffer[] = [];
  let total = 0;
  let truncated = false;

  try {
    for await (const chunk of stream) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const room = maxBytes - total;

      if (room <= 0) {
        truncated = true;
        break;
      }
      if (buffer.length > room) {
        chunks.push(buffer.subarray(0, room));
        total += room;
        truncated = true;
        break;
      }

      chunks.push(buffer);
      total += buffer.length;
    }
  } catch (error) {
    // A premature close after hitting the cap is expected.
    if (!truncated) throw error;
  }

  if (truncated) onTruncate?.();
  return { text: Buffer.concat(chunks).toString("utf8"), truncated };
}

interface RequestConfig {
  method: "GET" | "HEAD" | "OPTIONS";
  timeoutMs: number;
  maxBytes: number;
  readBody: boolean;
  headers?: Record<string, string>;
}

function requestOnce(
  url: URL,
  addresses: PublicAddress[],
  config: RequestConfig
): Promise<SafeFetchResult> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const pinned = addresses[0];

    const options: https.RequestOptions = {
      protocol: url.protocol,
      hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: config.method,
      lookup: pinnedLookup(pinned),
      // Don't invent a User-Agent the target can fingerprint differently.
      headers: {
        Host: url.host,
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
        ...config.headers,
      },
    };

    if (isHttps) {
      options.rejectUnauthorized = true;
      // SNI takes a hostname, never an IP literal.
      if (!isIP(hostname)) options.servername = hostname;
    }

    const state: { settled: boolean; timer?: NodeJS.Timeout } = { settled: false };

    const settle = (action: () => void) => {
      if (state.settled) return;
      state.settled = true;
      if (state.timer) clearTimeout(state.timer);
      action();
    };

    const request = transport.request(options, (response) => {
      const headers = new Headers();
      for (const [key, value] of Object.entries(response.headers)) {
        if (value === undefined) continue;
        headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
      }

      const status = response.statusCode ?? 0;
      const base = {
        ok: status >= 200 && status < 300,
        status,
        headers,
        finalUrl: url.toString(),
        truncated: false,
        redirects: [] as RedirectHop[],
      };

      if (!config.readBody || config.method === "HEAD") {
        response.destroy();
        settle(() => resolve({ ...base, text: null }));
        return;
      }

      const decoder = decoderFor(headers.get("content-encoding") ?? "");
      // Swallow late errors caused by destroying a truncated stream.
      response.on("error", () => {});
      decoder?.on("error", () => {});

      const source = decoder ? response.pipe(decoder) : response;

      readCapped(source as AsyncIterable<Buffer>, config.maxBytes, () => {
        response.destroy();
        decoder?.destroy();
      }).then(
        ({ text, truncated }) => settle(() => resolve({ ...base, text, truncated })),
        (error) => settle(() => reject(error))
      );
    });

    state.timer = setTimeout(() => {
      request.destroy(new Error("Request timed out."));
    }, config.timeoutMs);

    request.setTimeout(config.timeoutMs, () => {
      request.destroy(new Error("Request timed out."));
    });
    request.on("error", (error) => settle(() => reject(error)));
    request.end();
  });
}

/**
 * Resolve a redirect Location against the current URL and validate it before
 * the next connection. Keeping this pure makes the redirect rule testable
 * without opening a socket.
 */
export function resolveRedirectTarget(current: string, location: string): string {
  let next: string;
  try {
    next = new URL(location, current).toString();
    parsePublicUrl(next);
  } catch (error) {
    if (error instanceof BlockedUrlError) {
      throw new BlockedUrlError("That URL redirects to an address that can't be audited.");
    }
    throw new Error("That URL redirected to an invalid location.");
  }
  return next;
}

/**
 * Follow redirects manually so every hop is validated. A public host that
 * redirects to 169.254.169.254 or an internal name is rejected here.
 */
export async function safeFetch(
  input: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  let current = input;
  let method = options.method ?? "GET";
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const readBody = options.readBody ?? true;
  const deadline = Date.now() + (options.totalTimeoutMs ?? 15_000);
  const redirects: RedirectHop[] = [];

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error("Request timed out.");
    }

    const url = parsePublicUrl(current);
    const addresses = await resolvePublicAddresses(url.hostname);

    const result = await requestOnce(url, addresses, {
      method,
      timeoutMs: Math.min(timeoutMs, remaining),
      maxBytes,
      readBody,
      headers: options.headers,
    });

    const location = result.headers.get("location");
    if (!REDIRECT_STATUS.has(result.status) || !location) {
      return { ...result, redirects: [...redirects] };
    }
    if (hop === maxRedirects) {
      throw new Error("Too many redirects.");
    }

    redirects.push({
      url: url.toString(),
      status: result.status,
      location,
      referrerPolicy: result.headers.get("referrer-policy") ?? undefined,
    });
    current = resolveRedirectTarget(url.toString(), location);

    if (
      result.status === 303 ||
      ((result.status === 301 || result.status === 302) && method !== "GET" && method !== "HEAD")
    ) {
      method = "GET";
    }
  }

  throw new Error("Too many redirects.");
}
