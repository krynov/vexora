import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedReport } from "./share";
import { encodeShare } from "./share";
import type {
  TrackedReportRecord,
  TrackingStore,
} from "./tracking-store";
import { createTrackingId } from "./tracking";

const limitMock = vi.hoisted(() => vi.fn());
const getStoreMock = vi.hoisted(() => vi.fn());
const verifyMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/audit/guard")>();
  return { ...actual, rateLimit: limitMock };
});

vi.mock("@/lib/report/tracking-store", () => ({
  getTrackingStore: getStoreMock,
}));

vi.mock("@/lib/auth/token", () => ({
  verifyRequestUser: verifyMock,
}));

let POST: typeof import("@/app/api/report/track/route").POST;
let GET: typeof import("@/app/api/report/track/route").GET;

const CREATED_AT = 1_800_000_000_000;

const payload: SharedReport = {
  v: 1,
  u: "https://example.com/",
  h: "example.com",
  s: 8.4,
  d: "2026-01-01T00:00:00.000Z",
  c: [{ i: "seo", t: "SEO", s: 8.5 }],
  f: [{ t: "Add canonical", r: "Point canonical at the final URL." }],
  sh: "b".repeat(64),
  ph: null,
  dt: {
    b: 1,
    c: 0,
    sd: 0,
    ad: 0,
    rs: 0,
    s: "Baseline snapshot: no earlier audit of this host is stored yet.",
  },
};

class MemoryTrackingStore implements TrackingStore {
  readonly records = new Map<string, TrackedReportRecord>();
  readonly saveCalls: TrackedReportRecord[] = [];

  constructor(initial: TrackedReportRecord[] = []) {
    for (const record of initial) this.records.set(record.id, { ...record });
  }

  async save(record: TrackedReportRecord): Promise<void> {
    this.saveCalls.push({ ...record });
    this.records.set(record.id, { ...record });
  }

  async get(id: string): Promise<TrackedReportRecord | null> {
    const record = this.records.get(id);
    return record ? { ...record } : null;
  }
}

let store: MemoryTrackingStore;

beforeAll(async () => {
  ({ POST, GET } = await import("@/app/api/report/track/route"));
});

beforeEach(() => {
  store = new MemoryTrackingStore();
  getStoreMock.mockReset();
  getStoreMock.mockResolvedValue(store);
  verifyMock.mockReset();
  limitMock.mockReset();
  limitMock.mockResolvedValue({ allowed: true, retryAfter: 0, remaining: 29 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function postRequest(
  body: unknown = { share: encodeShare(payload) },
  options: {
    rawBody?: string;
    headers?: Record<string, string>;
  } = {}
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "203.0.113.9",
    ...options.headers,
  };
  return new Request("http://localhost/api/report/track", {
    method: "POST",
    headers,
    body: options.rawBody ?? JSON.stringify(body),
  });
}

function getRequest(id?: string, param: "id" | "tid" = "id"): Request {
  const url = new URL("http://localhost/api/report/track");
  if (id !== undefined) url.searchParams.set(param, id);
  return new Request(url, {
    method: "GET",
    headers: { "x-forwarded-for": "203.0.113.9" },
  });
}

describe("POST /api/report/track", () => {
  it("mints and persists a verifiable tracking ID for a valid share payload", async () => {
    const response = await POST(postRequest());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(typeof body.id).toBe("string");
    expect(body.id).toMatch(/^vx_[0-9a-f]{36}$/);
    expect(body.sharePath).toBe(`/share?tid=${String(body.id)}`);
    expect(body.payload).toEqual(payload);
    expect(typeof body.createdAt).toBe("number");

    expect(store.saveCalls).toHaveLength(1);
    expect(store.saveCalls[0]).toEqual({
      id: body.id,
      payload,
      uid: null,
      createdAt: body.createdAt,
    });
    expect(await store.get(String(body.id))).toEqual({
      id: body.id,
      payload,
      uid: null,
      createdAt: body.createdAt,
    });
    expect(verifyMock).not.toHaveBeenCalled();
  });

  it("attaches the uid best-effort when an auth header is present", async () => {
    verifyMock.mockResolvedValue({ uid: "user-abc", email: "a@b.c" });
    const withAuth = await POST(
      postRequest(
        { share: encodeShare(payload) },
        { headers: { authorization: "Bearer token" } }
      )
    );
    expect(withAuth.status).toBe(201);
    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(store.saveCalls[0].uid).toBe("user-abc");

    // A rejected auth header must not fail share creation.
    verifyMock.mockRejectedValueOnce(new Error("bad token"));
    const badAuth = await POST(
      postRequest(
        { share: encodeShare(payload) },
        { headers: { authorization: "Bearer bad" } }
      )
    );
    expect(badAuth.status).toBe(201);
    expect(store.saveCalls[1].uid).toBeNull();
  });

  it("rejects invalid, missing and oversized payloads before touching storage", async () => {
    const cases: Array<{ response: () => Promise<Response>; status: number }> = [
      { response: () => POST(postRequest({ share: "not-a-payload" })), status: 400 },
      { response: () => POST(postRequest({ share: "" })), status: 400 },
      { response: () => POST(postRequest({})), status: 400 },
      { response: () => POST(postRequest({ share: 42 })), status: 400 },
      { response: () => POST(postRequest([payload])), status: 400 },
      { response: () => POST(postRequest({ share: "A".repeat(12_001) })), status: 400 },
      { response: () => POST(postRequest(undefined, { rawBody: "{not json" })), status: 400 },
      {
        response: () =>
          POST(
            postRequest(
              { share: encodeShare(payload) },
              { headers: { "content-type": "text/plain" } }
            )
          ),
        status: 415,
      },
      {
        response: () =>
          POST(
            postRequest(
              {},
              {
                rawBody: JSON.stringify({ share: "A".repeat(20_000) }),
              }
            )
          ),
        status: 413,
      },
    ];

    for (const testCase of cases) {
      const response = await testCase.response();
      expect(response.status).toBe(testCase.status);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(getStoreMock).not.toHaveBeenCalled();
    expect(store.saveCalls).toHaveLength(0);
  });

  it("returns 503 when storage is unavailable or fails without leaking details", async () => {
    getStoreMock.mockResolvedValueOnce(null);
    const unavailable = await POST(postRequest());
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({
      error: expect.stringMatching(/aren't available right now/i),
    });

    getStoreMock.mockResolvedValueOnce({
      save: async () => {
        throw new Error("firestore exploded: internal detail");
      },
      get: async () => null,
    });
    const failed = await POST(postRequest());
    const body = (await failed.json()) as { error: string };
    expect(failed.status).toBe(503);
    expect(body.error).toMatch(/couldn't save this tracking ID/i);
    expect(body.error).not.toContain("firestore");
    expect(body.error).not.toContain("internal detail");
  });

  it("rate-limits tracking creation per client IP", async () => {
    limitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 17, remaining: 0 });
    const response = await POST(postRequest());
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("17");
    expect(body.error).toMatch(/too many tracking requests/i);
    expect(limitMock).toHaveBeenCalledWith("report-track:203.0.113.9", 30, 60_000);
    expect(getStoreMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/report/track", () => {
  function seed(): TrackedReportRecord {
    const record: TrackedReportRecord = {
      id: createTrackingId(),
      payload,
      uid: null,
      createdAt: CREATED_AT,
    };
    store = new MemoryTrackingStore([record]);
    getStoreMock.mockResolvedValue(store);
    return record;
  }

  it("verifies the HMAC suffix and returns the stored share payload", async () => {
    const record = seed();
    const response = await GET(getRequest(record.id));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      id: record.id,
      verified: true,
      payload,
      createdAt: CREATED_AT,
    });

    // `tid` is accepted as an alias of `id`.
    const viaTid = await GET(getRequest(record.id, "tid"));
    expect(viaTid.status).toBe(200);
    expect(await viaTid.json()).toEqual(body);

    // Uppercase + whitespace still resolves to the canonical ID.
    const normalised = await GET(getRequest(`  ${record.id.toUpperCase()}  `));
    expect(normalised.status).toBe(200);
    expect(await normalised.json()).toEqual(body);
  });

  it("rejects malformed and tampered IDs before touching storage", async () => {
    const record = seed();
    const tampered = `${record.id.slice(0, -1)}${record.id.endsWith("0") ? "1" : "0"}`;
    for (const candidate of [undefined, "", "vx_123", "VX-ABC123", tampered]) {
      const response = await GET(getRequest(candidate));
      expect(response.status, String(candidate)).toBe(400);
      expect(await response.json()).toMatchObject({
        error: expect.stringMatching(/tracking ID/i),
      });
    }
    expect(getStoreMock).not.toHaveBeenCalled();
  });

  it("returns 404 for a valid but unknown tracking ID", async () => {
    store = new MemoryTrackingStore();
    getStoreMock.mockResolvedValue(store);
    const response = await GET(getRequest(createTrackingId()));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: expect.stringMatching(/no shared scorecard found/i),
    });
  });

  it("returns 503 when storage is unavailable or fails without leaking errors", async () => {
    const record = seed();

    getStoreMock.mockResolvedValueOnce(null);
    const unavailable = await GET(getRequest(record.id));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({
      error: expect.stringMatching(/aren't available right now/i),
    });

    getStoreMock.mockResolvedValueOnce({
      save: async () => {},
      get: async () => {
        throw new Error("firestore exploded: internal detail");
      },
    });
    const failed = await GET(getRequest(record.id));
    const body = (await failed.json()) as { error: string };
    expect(failed.status).toBe(503);
    expect(body.error).toMatch(/couldn't look up that tracking ID/i);
    expect(body.error).not.toContain("firestore");
    expect(body.error).not.toContain("internal detail");
  });

  it("rate-limits lookups per client IP", async () => {
    const record = seed();
    limitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 30, remaining: 0 });
    const response = await GET(getRequest(record.id));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(limitMock).toHaveBeenCalledWith("report-track:203.0.113.9", 30, 60_000);
    expect(getStoreMock).not.toHaveBeenCalled();
  });
});
