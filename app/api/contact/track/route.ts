import { NextResponse } from "next/server";
import { clientKeyFromHeaders, rateLimit } from "@/lib/audit/guard";
import {
  PayloadTooLargeError,
  readJsonBody,
  UnsupportedMediaTypeError,
} from "@/lib/audit/request";
import {
  getTicketStore,
  normaliseTicketReference,
  parseTicketUpdate,
  readAdminApiKey,
  toPublicTicket,
  verifyAdminBearer,
  type TicketStore,
} from "@/lib/contact/tickets";

/**
 * Contact ticket tracking.
 *
 *   GET   /api/contact/track?ref=VX-XXXXXX   public status lookup
 *   GET   /api/contact/track?all=true        admin list (Bearer ADMIN_API_KEY)
 *   PATCH /api/contact/track?ref=VX-XXXXXX   admin update (Bearer ADMIN_API_KEY)
 *
 * The views here are limited to the reference, status, timestamps and an
 * optional short admin note. Names, emails and message bodies never leave
 * Firestore through this endpoint.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4_096;
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const STORAGE_UNAVAILABLE =
  "Ticket tracking isn't available right now. Please try again later.";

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
    `contact-track:${ip}`,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_MS
  );
  if (limited.allowed) return null;

  const retryAfter = Math.max(1, limited.retryAfter);
  return json(
    {
      error: `Too many tracking checks from this connection. Try again in ${retryAfter} seconds.`,
    },
    429,
    { "Retry-After": String(retryAfter) }
  );
}

function referenceFrom(
  req: Request,
  raw: Record<string, unknown> = {}
): string | null {
  const query = new URL(req.url).searchParams.get("ref");
  return normaliseTicketReference(query ?? raw.ref ?? raw.referenceId);
}

async function resolveStore(): Promise<TicketStore | null> {
  try {
    const store = await getTicketStore();
    if (!store) {
      console.error("[contact/track] ticket storage is not configured");
    }
    return store;
  } catch (error) {
    console.error(
      "[contact/track] ticket storage failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return null;
  }
}

function invalidReference(): NextResponse {
  return json(
    { error: "Enter a valid reference ID in the format VX-XXXXXX." },
    400
  );
}

function unauthorized(): NextResponse {
  return json({ error: "Unauthorized." }, 401, { "WWW-Authenticate": "Bearer" });
}

/**
 * Admin-only list used by `/admin/tickets`. Validates the bearer key before
 * reading anything from Firestore and returns only the public ticket fields.
 */
async function listAllTickets(req: Request): Promise<NextResponse> {
  const adminKey = readAdminApiKey();
  if (!adminKey) {
    console.error("[contact/track] ADMIN_API_KEY is not configured");
    return json({ error: "Admin ticket access isn't configured." }, 503);
  }
  if (!verifyAdminBearer(req.headers.get("authorization"), adminKey)) {
    return unauthorized();
  }

  const store = await resolveStore();
  if (!store) return json({ error: STORAGE_UNAVAILABLE }, 503);

  try {
    const records = await store.list();
    // Newest first, regardless of the backing store's default ordering. The
    // admin list always carries `adminNote` (empty string when there is none)
    // so every row has the same shape; everything else stays stripped.
    const tickets = [...records]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((record) => ({ ...toPublicTicket(record), adminNote: record.adminNote }));
    return json({ tickets }, 200);
  } catch (error) {
    console.error(
      "[contact/track] list failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't load tickets right now. Please try again in a moment." },
      503
    );
  }
}

export async function GET(req: Request): Promise<NextResponse> {
  const limited = await enforceRateLimit(req);
  if (limited) return limited;

  if (new URL(req.url).searchParams.get("all") === "true") {
    return listAllTickets(req);
  }

  const reference = referenceFrom(req);
  if (!reference) return invalidReference();

  const store = await resolveStore();
  if (!store) return json({ error: STORAGE_UNAVAILABLE }, 503);

  try {
    const record = await store.get(reference);
    if (!record) {
      return json({ error: "No ticket found for that reference ID." }, 404);
    }
    return json(toPublicTicket(record), 200);
  } catch (error) {
    console.error(
      "[contact/track] lookup failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Ticket tracking is temporarily unavailable. Please try again in a moment." },
      503
    );
  }
}

export async function PATCH(req: Request): Promise<NextResponse> {
  const limited = await enforceRateLimit(req);
  if (limited) return limited;

  const adminKey = readAdminApiKey();
  if (!adminKey) {
    console.error("[contact/track] ADMIN_API_KEY is not configured");
    return json({ error: "Admin ticket updates aren't configured." }, 503);
  }
  if (!verifyAdminBearer(req.headers.get("authorization"), adminKey)) {
    return unauthorized();
  }

  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return json({ error: error.message }, 413);
    }
    if (error instanceof UnsupportedMediaTypeError) {
      return json({ error: error.message }, 415);
    }
    return json({ error: "Invalid request body." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid request body." }, 400);
  }
  const raw = body as Record<string, unknown>;

  const reference = referenceFrom(req, raw);
  if (!reference) return invalidReference();

  const update = parseTicketUpdate(raw);
  if (!update.ok) return json({ error: update.error }, 400);

  const store = await resolveStore();
  if (!store) return json({ error: STORAGE_UNAVAILABLE }, 503);

  try {
    const record = await store.update(reference, update.value);
    if (!record) {
      return json({ error: "No ticket found for that reference ID." }, 404);
    }
    return json(toPublicTicket(record), 200);
  } catch (error) {
    console.error(
      "[contact/track] update failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return json(
      { error: "Couldn't update the ticket right now. Please try again in a moment." },
      503
    );
  }
}
