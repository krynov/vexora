import { NextResponse } from "next/server";
import { clientKeyFromHeaders, rateLimit } from "@/lib/audit/guard";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import { verifyRequestUser } from "@/lib/auth/token";
import { decodeShare } from "@/lib/report/share";
import {
  createTrackingId,
  verifyTrackingId,
} from "@/lib/report/tracking";
import { normaliseTrackingIdFormat } from "@/lib/report/tracking-shared";
import { getTrackingStore } from "@/lib/report/tracking-store";

/**
 * Shared-report Tracking IDs.
 *
 *   POST /api/report/track   { share: "<encoded #r= payload>" }
 *        -> 201 { id: "vx_...", sharePath, payload, createdAt }
 *   GET  /api/report/track?id=vx_...
 *        -> 200 { id, verified: true, payload, createdAt }
 *
 * POST validates and sanitises the scorecard through `decodeShare()` before
 * persisting it, so a tracking ID can never point at more than the public
 * shared payload. GET verifies the HMAC suffix of the ID before touching
 * Firestore, so made-up or tampered IDs are rejected cheaply. Tracking IDs are
 * optional: the share link still carries the payload in its URL fragment.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 16_384;
const MAX_SHARE_LENGTH = 12_000;
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

const STORAGE_UNAVAILABLE =
  "Tracking IDs aren't available right now. Share links still carry the scorecard in the URL.";

function json(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

async function enforceRateLimit(req: Request): Promise<NextResponse | null> {
  const ip = clientKeyFromHeaders(req.headers);
  const limited = await rateLimit(
    `report-track:${ip}`,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS
  );
  if (limited.allowed) return null;
  const retryAfter = Math.max(1, limited.retryAfter);
  return json(
    {
      error: `Too many tracking requests from this connection. Try again in ${retryAfter} seconds.`,
    },
    429,
    { "Retry-After": String(retryAfter) }
  );
}

async function optionalUid(req: Request): Promise<string | null> {
  // Share creation works signed out. When an auth header is present we attach
  // the owner uid on a best-effort basis so account purge can clean it up.
  if (!req.headers.get("authorization")) return null;
  try {
    const user = await verifyRequestUser(req);
    return user.uid;
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const limited = await enforceRateLimit(req);
  if (limited) return limited;

  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) return json({ error: error.message }, 413);
    if (error instanceof UnsupportedMediaTypeError) return json({ error: error.message }, 415);
    return json({ error: "Invalid request body." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid request body." }, 400);
  }

  const raw = (body as { share?: unknown }).share;
  if (typeof raw !== "string" || !raw || raw.length > MAX_SHARE_LENGTH) {
    return json({ error: "A valid shared scorecard payload is required." }, 400);
  }
  const payload = decodeShare(raw);
  if (!payload) {
    return json({ error: "That shared scorecard payload is invalid or truncated." }, 400);
  }

  const store = await getTrackingStore();
  if (!store) return json({ error: STORAGE_UNAVAILABLE }, 503);

  const id = createTrackingId();
  const createdAt = Date.now();
  const uid = await optionalUid(req);

  try {
    await store.save({ id, payload, uid, createdAt });
  } catch (error) {
    console.error(
      "[report/track] save failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json({ error: "Couldn't save this tracking ID right now. Try again in a moment." }, 503);
  }

  return json(
    {
      id,
      sharePath: `/share?tid=${encodeURIComponent(id)}`,
      payload,
      createdAt,
    },
    201
  );
}

export async function GET(req: Request): Promise<NextResponse> {
  const limited = await enforceRateLimit(req);
  if (limited) return limited;

  const params = new URL(req.url).searchParams;
  const supplied = params.get("id") ?? params.get("tid") ?? "";
  const formatted = normaliseTrackingIdFormat(supplied);
  if (!formatted) {
    return json(
      { error: "Enter a valid tracking ID in the format shown on your shared report." },
      400
    );
  }
  const id = verifyTrackingId(formatted);
  if (!id) {
    return json({ error: "That tracking ID isn't valid." }, 400);
  }

  const store = await getTrackingStore();
  if (!store) return json({ error: STORAGE_UNAVAILABLE }, 503);

  try {
    const record = await store.get(id);
    if (!record || record.id !== id) {
      return json({ error: "No shared scorecard found for that tracking ID." }, 404);
    }
    return json(
      {
        id: record.id,
        verified: true,
        payload: record.payload,
        createdAt: record.createdAt,
      },
      200
    );
  } catch (error) {
    console.error(
      "[report/track] lookup failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't look up that tracking ID right now. Try again in a moment." },
      503
    );
  }
}
