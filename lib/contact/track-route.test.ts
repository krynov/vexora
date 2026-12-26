import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from "@/lib/admin/auth";
import type {
  ContactTicketRecord,
  TicketPatch,
  TicketStore,
} from "@/lib/contact/tickets";

const getStoreMock = vi.hoisted(() => vi.fn());
const limitMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/audit/guard")>();
  return { ...actual, rateLimit: limitMock };
});

vi.mock("@/lib/contact/tickets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/contact/tickets")>();
  return { ...actual, getTicketStore: getStoreMock };
});

let GET: typeof import("@/app/api/contact/track/route").GET;
let PATCH: typeof import("@/app/api/contact/track/route").PATCH;

const originalAdminKey = process.env.ADMIN_API_KEY;
const ADMIN_KEY = "test-admin-key";

const CREATED_AT = 1_800_000_000_000;
const UPDATED_AT = 1_800_000_500_000;

const stored: ContactTicketRecord = {
  referenceId: "VX-ABC123",
  status: "Received",
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  topic: "security",
  topicLabel: "Security report",
  summary: "Private summary that must never leak",
  adminNote: "",
  email: "ada@example.com",
};

class MemoryTicketStore implements TicketStore {
  readonly tickets = new Map<string, ContactTicketRecord>();
  readonly updateCalls: Array<{ referenceId: string; patch: TicketPatch }> = [];
  readonly updateTime = UPDATED_AT;

  constructor(initial: ContactTicketRecord[] = []) {
    for (const ticket of initial) this.tickets.set(ticket.referenceId, { ...ticket });
  }

  async create(ticket: ContactTicketRecord): Promise<void> {
    this.tickets.set(ticket.referenceId, { ...ticket });
  }

  async get(referenceId: string): Promise<ContactTicketRecord | null> {
    const ticket = this.tickets.get(referenceId);
    return ticket ? { ...ticket } : null;
  }

  async list(): Promise<ContactTicketRecord[]> {
    return [...this.tickets.values()]
      .map((ticket) => ({ ...ticket }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async update(
    referenceId: string,
    patch: TicketPatch
  ): Promise<ContactTicketRecord | null> {
    this.updateCalls.push({ referenceId, patch: { ...patch } });
    const existing = this.tickets.get(referenceId);
    if (!existing) return null;

    const updated: ContactTicketRecord = {
      ...existing,
      status: patch.status,
      updatedAt: this.updateTime,
      adminNote: patch.adminNote === undefined ? existing.adminNote : patch.adminNote,
    };
    this.tickets.set(referenceId, updated);
    return { ...updated };
  }
}

let store: MemoryTicketStore;

beforeAll(async () => {
  ({ GET, PATCH } = await import("@/app/api/contact/track/route"));
});

beforeEach(() => {
  process.env.ADMIN_API_KEY = ADMIN_KEY;
  store = new MemoryTicketStore([stored]);
  getStoreMock.mockReset();
  getStoreMock.mockResolvedValue(store);
  limitMock.mockReset();
  limitMock.mockResolvedValue({ allowed: true, retryAfter: 0, remaining: 29 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  if (originalAdminKey === undefined) delete process.env.ADMIN_API_KEY;
  else process.env.ADMIN_API_KEY = originalAdminKey;
  vi.restoreAllMocks();
});

function getRequest(ref?: string): Request {
  const url = new URL("http://localhost/api/contact/track");
  if (ref !== undefined) url.searchParams.set("ref", ref);
  return new Request(url, {
    method: "GET",
    headers: { "x-forwarded-for": "203.0.113.9" },
  });
}

interface PatchOptions {
  ref?: string;
  body?: unknown;
  rawBody?: string;
  auth?: string | null;
  headers?: Record<string, string>;
}

function patchRequest(options: PatchOptions = {}): Request {
  const url = new URL("http://localhost/api/contact/track");
  if (options.ref !== undefined) url.searchParams.set("ref", options.ref);

  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "203.0.113.9",
    ...options.headers,
  };
  if (typeof options.auth === "string") headers.authorization = options.auth;

  return new Request(url, {
    method: "PATCH",
    headers,
    body: options.rawBody ?? JSON.stringify(options.body ?? {}),
  });
}

describe("GET /api/contact/track", () => {
  it("returns only the public view of a ticket", async () => {
    const response = await GET(getRequest("VX-ABC123"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(body).toEqual({
      referenceId: "VX-ABC123",
      status: "Received",
      createdAt: new Date(CREATED_AT).toISOString(),
      updatedAt: new Date(CREATED_AT).toISOString(),
    });
    expect(Object.keys(body).sort()).toEqual(
      ["createdAt", "referenceId", "status", "updatedAt"].sort()
    );

    const serialised = JSON.stringify(body);
    expect(serialised).not.toContain("Private summary");
    expect(serialised).not.toContain("Security report");
    expect(serialised).not.toContain("adminNote");
    // The public tracker lookup never exposes the sender email.
    expect(serialised).not.toContain("email");
    expect(serialised).not.toContain("ada@example.com");
  });

  it("normalises the reference and returns a public admin note when set", async () => {
    store = new MemoryTicketStore([
      {
        ...stored,
        status: "In Progress",
        updatedAt: UPDATED_AT,
        adminNote: "Looking into this now.",
      },
    ]);
    getStoreMock.mockResolvedValue(store);

    const response = await GET(getRequest("  vx-abc123  "));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      referenceId: "VX-ABC123",
      status: "In Progress",
      createdAt: new Date(CREATED_AT).toISOString(),
      updatedAt: new Date(UPDATED_AT).toISOString(),
      adminNote: "Looking into this now.",
    });
  });

  it("rejects missing or malformed references without touching storage", async () => {
    for (const ref of [undefined, "", "VX-123", "VX-ABC12G", "XX-ABC123", "ABC123"]) {
      const response = await GET(getRequest(ref));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: expect.stringMatching(/VX-XXXXXX/),
      });
    }
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown reference", async () => {
    const response = await GET(getRequest("VX-000000"));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(404);
    expect(body.error).toMatch(/no ticket found/i);
  });

  it("rate-limits lookups per client IP with Retry-After", async () => {
    limitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 45, remaining: 0 });

    const response = await GET(getRequest("VX-ABC123"));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("45");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.error).toMatch(/too many tracking checks/i);
    expect(limitMock).toHaveBeenCalledWith("contact-track:203.0.113.9", 30, 60_000);
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("returns 503 when ticket storage is not configured", async () => {
    getStoreMock.mockResolvedValueOnce(null);

    const response = await GET(getRequest("VX-ABC123"));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/isn't available right now/i);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 without leaking internal errors when storage fails", async () => {
    getStoreMock.mockResolvedValueOnce({
      create: async () => {},
      get: async () => {
        throw new Error("firestore exploded: internal detail");
      },
      update: async () => null,
    });

    const response = await GET(getRequest("VX-ABC123"));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/temporarily unavailable/i);
    expect(body.error).not.toContain("firestore");
    expect(body.error).not.toContain("internal detail");
  });

  it("returns 503 when ticket storage itself throws while loading", async () => {
    getStoreMock.mockRejectedValueOnce(new Error("admin SDK failed"));

    const response = await GET(getRequest("VX-ABC123"));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/isn't available right now/i);
  });
});

function listRequest(auth?: string | null): Request {
  const headers: Record<string, string> = { "x-forwarded-for": "203.0.113.9" };
  if (typeof auth === "string") headers.authorization = auth;
  return new Request("http://localhost/api/contact/track?all=true", {
    method: "GET",
    headers,
  });
}

describe("GET /api/contact/track?all=true", () => {
  const older: ContactTicketRecord = {
    ...stored,
    referenceId: "VX-111111",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  };
  const middle: ContactTicketRecord = {
    ...stored,
    referenceId: "VX-222222",
    status: "In Progress",
    createdAt: CREATED_AT + 1_000,
    updatedAt: UPDATED_AT,
    adminNote: "Looking into this now.",
  };
  const newer: ContactTicketRecord = {
    ...stored,
    referenceId: "VX-333333",
    status: "Replied",
    createdAt: CREATED_AT + 2_000,
    updatedAt: UPDATED_AT + 1_000,
    adminNote: "Fixed and deployed.",
  };

  it("returns 503 when ADMIN_API_KEY is not configured", async () => {
    delete process.env.ADMIN_API_KEY;

    const response = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: expect.stringMatching(/isn't configured/i),
    });
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("rejects missing or invalid bearer tokens without reading tickets", async () => {
    for (const auth of [undefined, "", "Bearer wrong-key", `Basic ${ADMIN_KEY}`]) {
      const response = await GET(listRequest(auth));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
      expect(await response.json()).toMatchObject({ error: "Unauthorized." });
    }
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("returns every ticket newest first, limited to admin list fields", async () => {
    // Insert out of order to prove the endpoint sorts independently of storage.
    store = new MemoryTicketStore([middle, older, newer]);
    getStoreMock.mockResolvedValue(store);

    const response = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    const body = (await response.json()) as { tickets: Array<Record<string, unknown>> };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.tickets.map((ticket) => ticket.referenceId)).toEqual([
      "VX-333333",
      "VX-222222",
      "VX-111111",
    ]);
    expect(body.tickets[0]).toEqual({
      referenceId: "VX-333333",
      status: "Replied",
      createdAt: new Date(CREATED_AT + 2_000).toISOString(),
      updatedAt: new Date(UPDATED_AT + 1_000).toISOString(),
      adminNote: "Fixed and deployed.",
      email: "ada@example.com",
    });
    expect(body.tickets[1]).toMatchObject({
      status: "In Progress",
      adminNote: "Looking into this now.",
      email: "ada@example.com",
    });
    expect(body.tickets[2]).toMatchObject({
      referenceId: "VX-111111",
      adminNote: "",
      email: "ada@example.com",
    });
    expect(Object.keys(body.tickets[2]).sort()).toEqual(
      ["adminNote", "createdAt", "email", "referenceId", "status", "updatedAt"].sort()
    );

    const serialised = JSON.stringify(body);
    expect(serialised).not.toContain("Private summary");
    expect(serialised).not.toContain("Security report");
    expect(serialised).not.toContain("topic");
    // The authenticated admin list carries the sender email for the ticket ->
    // plan handoff link, but never the message summary or topic.
    expect(serialised).toContain("ada@example.com");
  });

  it("returns an empty email for legacy tickets stored before sender emails", async () => {
    store = new MemoryTicketStore([
      { ...stored, referenceId: "VX-444444", email: "" },
    ]);
    getStoreMock.mockResolvedValue(store);

    const response = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    const body = (await response.json()) as { tickets: Array<Record<string, unknown>> };

    expect(response.status).toBe(200);
    expect(body.tickets[0]).toMatchObject({
      referenceId: "VX-444444",
      email: "",
    });
  });

  it("returns an empty list when there are no tickets yet", async () => {
    store = new MemoryTicketStore([]);
    getStoreMock.mockResolvedValue(store);

    const response = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ tickets: [] });
  });

  it("does not treat other values of all as the admin list", async () => {
    // all=1 falls through to the public lookup and still requires a ref.
    const response = await GET(
      new Request("http://localhost/api/contact/track?all=1", {
        headers: { "x-forwarded-for": "203.0.113.9" },
      })
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: expect.stringMatching(/VX-XXXXXX/),
    });
  });

  it("returns 503 when ticket storage is unavailable or the list query fails", async () => {
    getStoreMock.mockResolvedValueOnce(null);
    const unconfigured = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    expect(unconfigured.status).toBe(503);

    getStoreMock.mockResolvedValueOnce({
      create: async () => {},
      get: async () => null,
      list: async () => {
        throw new Error("firestore exploded: internal detail");
      },
      update: async () => null,
    });
    const failed = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    const body = (await failed.json()) as { error: string };
    expect(failed.status).toBe(503);
    expect(body.error).toMatch(/couldn't load tickets/i);
    expect(body.error).not.toContain("firestore");
    expect(body.error).not.toContain("internal detail");
  });

  it("rate-limits the admin list as well", async () => {
    limitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 9, remaining: 0 });

    const response = await GET(listRequest(`Bearer ${ADMIN_KEY}`));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("9");
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("accepts x-admin-key and a signed admin session cookie without a bearer token", async () => {
    store = new MemoryTicketStore([middle, older, newer]);
    getStoreMock.mockResolvedValue(store);
    const token = createAdminSessionToken(ADMIN_KEY);

    const viaHeader = await GET(
      new Request("http://localhost/api/contact/track?all=true", {
        method: "GET",
        headers: {
          "x-forwarded-for": "203.0.113.9",
          "x-admin-key": ADMIN_KEY,
        },
      })
    );
    expect(viaHeader.status).toBe(200);
    expect(getStoreMock).toHaveBeenCalledTimes(1);

    const viaCookie = await GET(
      new Request("http://localhost/api/contact/track?all=true", {
        method: "GET",
        headers: {
          "x-forwarded-for": "203.0.113.9",
          cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
        },
      })
    );
    expect(viaCookie.status).toBe(200);
    const body = (await viaCookie.json()) as { tickets: Array<{ referenceId: string }> };
    expect(body.tickets.map((ticket) => ticket.referenceId)).toEqual([
      "VX-333333",
      "VX-222222",
      "VX-111111",
    ]);
  });

  it("rejects a tampered or expired admin session cookie with 401", async () => {
    const badCookie = `${ADMIN_SESSION_COOKIE}=v1.9999999999999.nonce.signature`;
    const response = await GET(
      new Request("http://localhost/api/contact/track?all=true", {
        method: "GET",
        headers: {
          "x-forwarded-for": "203.0.113.9",
          cookie: badCookie,
        },
      })
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(getStoreMock).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/contact/track", () => {
  it("returns 503 when ADMIN_API_KEY is not configured", async () => {
    delete process.env.ADMIN_API_KEY;

    const response = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied" },
      })
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: expect.stringMatching(/aren't configured/i),
    });
    expect(store.updateCalls).toHaveLength(0);
  });

  it("rejects missing or invalid bearer tokens with 401", async () => {
    const attempts: Array<{ auth?: string | null }> = [
      {},
      { auth: "Bearer wrong-key" },
      { auth: `Basic ${ADMIN_KEY}` },
      { auth: `Bearer ${ADMIN_KEY}-extra` },
      { auth: "" },
    ];

    for (const attempt of attempts) {
      const response = await PATCH(
        patchRequest({
          ref: "VX-ABC123",
          auth: attempt.auth,
          body: { status: "Replied", note: "Should not apply" },
        })
      );
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
      expect(await response.json()).toMatchObject({ error: "Unauthorized." });
    }

    expect(store.updateCalls).toHaveLength(0);
    expect((await store.get("VX-ABC123"))?.status).toBe("Received");
  });

  it("updates status and a sanitised public note, returning the public ticket", async () => {
    const response = await PATCH(
      patchRequest({
        ref: "  vx-abc123 ",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "replied", note: "  Fixed\r\nand deployed\t— please refresh.  " },
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      referenceId: "VX-ABC123",
      status: "Replied",
      createdAt: new Date(CREATED_AT).toISOString(),
      updatedAt: new Date(UPDATED_AT).toISOString(),
      adminNote: "Fixed and deployed — please refresh.",
    });
    expect(JSON.stringify(body)).not.toContain("Private summary");
    expect(store.updateCalls).toEqual([
      {
        referenceId: "VX-ABC123",
        patch: {
          status: "Replied",
          adminNote: "Fixed and deployed — please refresh.",
        },
      },
    ]);

    const persisted = await store.get("VX-ABC123");
    expect(persisted).toMatchObject({
      status: "Replied",
      updatedAt: UPDATED_AT,
      adminNote: "Fixed and deployed — please refresh.",
    });
  });

  it("keeps an existing note when the patch omits note and clears it with an empty string", async () => {
    store = new MemoryTicketStore([{ ...stored, adminNote: "Earlier public note" }]);
    getStoreMock.mockResolvedValue(store);

    const kept = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "In Progress" },
      })
    );
    expect(kept.status).toBe(200);
    expect(await kept.json()).toMatchObject({
      status: "In Progress",
      adminNote: "Earlier public note",
    });
    expect(store.updateCalls[0].patch).toEqual({ status: "In Progress" });

    const cleared = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied", note: "" },
      })
    );
    const clearedBody = (await cleared.json()) as Record<string, unknown>;
    expect(cleared.status).toBe(200);
    expect(clearedBody.status).toBe("Replied");
    expect("adminNote" in clearedBody).toBe(false);
    expect((await store.get("VX-ABC123"))?.adminNote).toBe("");
  });

  it("accepts the reference from the JSON body as well as the query string", async () => {
    const response = await PATCH(
      patchRequest({
        auth: `Bearer ${ADMIN_KEY}`,
        body: { referenceId: "vx-abc123", status: "In Progress" },
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      referenceId: "VX-ABC123",
      status: "In Progress",
    });
  });

  it("validates the reference, status and note before updating", async () => {
    const cases: Array<{ options: PatchOptions; pattern: RegExp }> = [
      {
        options: { ref: "not-a-ref", body: { status: "Replied" } },
        pattern: /VX-XXXXXX/,
      },
      {
        options: { ref: "VX-ABC123", body: { status: "Closed" } },
        pattern: /Received, In Progress, Replied/,
      },
      {
        options: { ref: "VX-ABC123", body: { note: "Missing status" } },
        pattern: /Received, In Progress, Replied/,
      },
      {
        options: {
          ref: "VX-ABC123",
          body: { status: "Replied", note: "x".repeat(321) },
        },
        pattern: /under 320 characters/,
      },
      {
        options: { ref: "VX-ABC123", body: { status: "Replied", note: 42 } },
        pattern: /must be text/,
      },
    ];

    for (const testCase of cases) {
      const response = await PATCH(
        patchRequest({ ...testCase.options, auth: `Bearer ${ADMIN_KEY}` })
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: expect.stringMatching(testCase.pattern),
      });
    }

    expect(store.updateCalls).toHaveLength(0);
  });

  it("handles malformed, non-object and oversized bodies", async () => {
    const invalidJson = await PATCH(
      patchRequest({ ref: "VX-ABC123", auth: `Bearer ${ADMIN_KEY}`, rawBody: "{not json" })
    );
    expect(invalidJson.status).toBe(400);
    expect(await invalidJson.json()).toMatchObject({ error: "Invalid request body." });

    const arrayBody = await PATCH(
      patchRequest({ ref: "VX-ABC123", auth: `Bearer ${ADMIN_KEY}`, rawBody: "[]" })
    );
    expect(arrayBody.status).toBe(400);
    expect(await arrayBody.json()).toMatchObject({ error: "Invalid request body." });

    const tooLarge = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied", note: "x".repeat(5_000) },
      })
    );
    expect(tooLarge.status).toBe(413);

    const wrongType = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        rawBody: "status=Replied",
        headers: { "content-type": "text/plain" },
      })
    );
    expect(wrongType.status).toBe(415);

    expect(store.updateCalls).toHaveLength(0);
  });

  it("returns 404 for an unknown ticket", async () => {
    const response = await PATCH(
      patchRequest({
        ref: "VX-000000",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied" },
      })
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: expect.stringMatching(/no ticket found/i),
    });
  });

  it("returns 503 when storage is unavailable or the update fails", async () => {
    getStoreMock.mockResolvedValueOnce(null);
    const unconfigured = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied" },
      })
    );
    expect(unconfigured.status).toBe(503);

    getStoreMock.mockResolvedValueOnce({
      create: async () => {},
      get: async () => null,
      update: async () => {
        throw new Error("firestore exploded: internal detail");
      },
    });
    const failed = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied" },
      })
    );
    const body = (await failed.json()) as { error: string };
    expect(failed.status).toBe(503);
    expect(body.error).toMatch(/couldn't update the ticket/i);
    expect(body.error).not.toContain("firestore");
  });

  it("rate-limits admin updates too", async () => {
    limitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 12, remaining: 0 });

    const response = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        auth: `Bearer ${ADMIN_KEY}`,
        body: { status: "Replied" },
      })
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("12");
    expect(store.updateCalls).toHaveLength(0);
  });

  it("accepts x-admin-key and the admin session cookie on PATCH", async () => {
    const token = createAdminSessionToken(ADMIN_KEY);

    const viaHeader = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        headers: { "x-admin-key": ADMIN_KEY },
        body: { status: "In Progress", note: "Checking the header" },
      })
    );
    expect(viaHeader.status).toBe(200);
    expect(await viaHeader.json()).toMatchObject({ status: "In Progress" });

    const viaCookie = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=${token}` },
        body: { status: "Replied", note: "Fixed via cookie session" },
      })
    );
    expect(viaCookie.status).toBe(200);
    expect(await viaCookie.json()).toMatchObject({
      status: "Replied",
      adminNote: "Fixed via cookie session",
    });
  });

  it("rejects a tampered admin session cookie on PATCH with 401", async () => {
    const response = await PATCH(
      patchRequest({
        ref: "VX-ABC123",
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=v1.9999999999999.nonce.signature` },
        body: { status: "Replied" },
      })
    );
    expect(response.status).toBe(401);
    expect(store.updateCalls).toHaveLength(0);
  });
});
