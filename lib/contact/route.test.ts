import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContactTicketRecord } from "./tickets";

const sendMock = vi.hoisted(() => vi.fn(async () => {}));
const limitMock = vi.hoisted(() => vi.fn());
const getTicketStoreMock = vi.hoisted(() => vi.fn());
const ticketCreateMock = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@/lib/contact/delivery", () => ({
  sendContactEmail: sendMock,
}));

vi.mock("@/lib/audit/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/audit/guard")>();
  return { ...actual, rateLimit: limitMock };
});

vi.mock("@/lib/contact/tickets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/contact/tickets")>();
  return { ...actual, getTicketStore: getTicketStoreMock };
});

let POST: typeof import("@/app/api/contact/route").POST;

const ENV_KEYS = [
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
  "CONTACT_TO_EMAIL",
  "CONTACT_EMAIL",
  "CONTACT_INBOX",
  "SUPPORT_EMAIL",
  "NEXT_PUBLIC_SUPPORT_EMAIL",
  "CONTACT_FROM_EMAIL",
  "MAIL_FROM",
  "EMAIL_FROM",
  "SMTP_FROM",
  "GMAIL_USER",
  "GMAIL_EMAIL",
  "GMAIL_ADDRESS",
  "GMAIL_APP_PASSWORD",
  "GMAIL_PASSWORD",
  "GMAIL_APP_PASS",
  "SMTP_USER",
  "SMTP_EMAIL",
  "SMTP_PASSWORD",
  "SMTP_PASS",
  "SMTP_HOST",
  "SMTP_PORT",
  "TURNSTILE_SECRET_KEY",
] as const;

const originalEnv = new Map<string, string | undefined>();

beforeAll(async () => {
  ({ POST } = await import("@/app/api/contact/route"));
});

beforeEach(() => {
  for (const key of ENV_KEYS) {
    originalEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  sendMock.mockClear();
  sendMock.mockImplementation(async () => {});
  ticketCreateMock.mockReset();
  ticketCreateMock.mockImplementation(async () => {});
  getTicketStoreMock.mockReset();
  getTicketStoreMock.mockResolvedValue({
    create: ticketCreateMock,
    get: vi.fn(),
    list: vi.fn(async () => []),
    update: vi.fn(),
  });
  limitMock.mockReset();
  limitMock.mockResolvedValue({ allowed: true, retryAfter: 0, remaining: 4 });
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnv.clear();
  vi.unstubAllGlobals();
});

function configureResend() {
  process.env.RESEND_API_KEY = "re_test";
  process.env.CONTACT_TO_EMAIL = "inbox@gmail.com";
  process.env.CONTACT_FROM_EMAIL = "Vexora Contact <hi@example.com>";
}

function makeRequest(overrides: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/contact", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.5",
      ...headers,
    },
    body: JSON.stringify({
      name: "Ada Lovelace",
      email: "Ada@Example.com",
      topic: "bug",
      message: "The audit page returns a 500 error when I submit a URL.",
      auditUrl: "https://example.com/report",
      ...overrides,
    }),
  });
}

describe("POST /api/contact", () => {
  it("delivers a valid message with reply-to set to the sender", async () => {
    configureResend();

    const response = await POST(makeRequest());
    const body = (await response.json()) as { ok?: boolean; reference?: string };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.ok).toBe(true);
    expect(body.reference).toMatch(/^VX-[0-9A-F]{6}$/);
    expect(sendMock).toHaveBeenCalledOnce();

    const [email, config] = sendMock.mock.calls[0] as unknown as [
      { replyTo: string; subject: string; text: string },
      { provider: string; to: string; from: string; apiKey: string },
    ];
    expect(email.replyTo).toBe("ada@example.com");
    expect(email.subject).toContain(body.reference);
    expect(email.text).toContain("Topic: Bug report");
    expect(email.text).toContain("Audit or report URL: https://example.com/report");
    expect(config).toMatchObject({
      provider: "resend",
      to: "inbox@gmail.com",
      from: "Vexora Contact <hi@example.com>",
      apiKey: "re_test",
    });

    // A tracker ticket is saved under the delivered reference with the
    // sender's normalised email for the admin ticket -> plan handoff. The
    // email and full message never appear in the public tracker view.
    expect(ticketCreateMock).toHaveBeenCalledOnce();
    const record = (ticketCreateMock.mock.calls[0] as unknown as [ContactTicketRecord])[0];
    expect(record.referenceId).toBe(body.reference);
    expect(record.status).toBe("Received");
    expect(record.topic).toBe("bug");
    expect(record.topicLabel).toBe("Bug report");
    expect(record.summary).toMatch(/audit page returns a 500/i);
    expect(record.createdAt).toBeTypeOf("number");
    expect(record.updatedAt).toBe(record.createdAt);
    expect(record.adminNote).toBe("");
    expect(record.email).toBe("ada@example.com");
    expect(JSON.stringify(record)).not.toContain("Ada Lovelace");
    expect(JSON.stringify(record)).not.toContain("full message");
    // The public response only carries the reference, never the sender.
    expect(JSON.stringify(body)).not.toContain("ada@example.com");
  });

  it("still reports delivery when ticket storage fails", async () => {
    configureResend();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    ticketCreateMock.mockRejectedValueOnce(new Error("firestore down"));

    const response = await POST(makeRequest());
    const body = (await response.json()) as { ok?: boolean; reference?: string };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.reference).toMatch(/^VX-[0-9A-F]{6}$/);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("still reports delivery when ticket storage is not configured", async () => {
    configureResend();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    getTicketStoreMock.mockResolvedValueOnce(null);

    const response = await POST(makeRequest());
    const body = (await response.json()) as { ok?: boolean; reference?: string };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.reference).toMatch(/^VX-[0-9A-F]{6}$/);
    expect(ticketCreateMock).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("drops honeypot submissions without sending", async () => {
    configureResend();

    const response = await POST(makeRequest({ website: "https://spam.example" }));
    const body = (await response.json()) as { ok?: boolean; reference?: string };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.reference).toMatch(/^VX-[0-9A-F]{6}$/);
    expect(sendMock).not.toHaveBeenCalled();
    expect(ticketCreateMock).not.toHaveBeenCalled();
  });

  it("rejects invalid input before delivery", async () => {
    configureResend();

    const response = await POST(makeRequest({ email: "not-an-email" }));
    const body = (await response.json()) as { error?: string; field?: string };

    expect(response.status).toBe(400);
    expect(body.field).toBe("email");
    expect(body.error).toMatch(/valid email/i);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns 413 for an oversized payload", async () => {
    configureResend();

    const response = await POST(makeRequest({ message: "x".repeat(20_000) }));
    expect(response.status).toBe(413);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rate-limits per client IP and includes Retry-After", async () => {
    configureResend();
    limitMock.mockResolvedValue({ allowed: false, retryAfter: 124, remaining: 0 });

    const response = await POST(makeRequest());
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("124");
    expect(body.error).toMatch(/too many messages/i);
    expect(limitMock).toHaveBeenCalledWith("contact:203.0.113.5", 5, 600_000);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns 503 when no delivery provider is configured", async () => {
    const response = await POST(makeRequest());
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(503);
    expect(body.error).toMatch(/isn't configured/i);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns a retryable 502 when delivery fails", async () => {
    configureResend();
    sendMock.mockRejectedValueOnce(new Error("Resend rejected the message (500)"));

    const response = await POST(makeRequest());
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(502);
    expect(body.error).toMatch(/try again/i);
    expect(body.error).not.toContain("Resend");
    expect(ticketCreateMock).not.toHaveBeenCalled();
  });

  it("requires a Turnstile token when configured, before delivery", async () => {
    configureResend();
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(makeRequest());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_required" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("verifies the token with Cloudflare pinned to the contact action", async () => {
    configureResend();
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true, action: "contact" }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(makeRequest({ captchaToken: "token-abc" }));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("challenges.cloudflare.com/turnstile/v0/siteverify");
    expect((init.body as URLSearchParams).get("response")).toBe("token-abc");
    expect(sendMock).toHaveBeenCalledOnce();
  });

  it("rejects a token minted for a different action", async () => {
    configureResend();
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: true, action: "audit" }), { status: 200 })
        )
    );

    const response = await POST(makeRequest({ captchaToken: "token-abc" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "captcha_failed" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("returns 503 when Cloudflare is unreachable", async () => {
    configureResend();
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const response = await POST(makeRequest({ captchaToken: "token-abc" }));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "captcha_unavailable" });
    expect(sendMock).not.toHaveBeenCalled();
  });
});
