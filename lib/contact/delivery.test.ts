import { afterEach, describe, expect, it, vi } from "vitest";
import { buildResendPayload, sendContactEmail } from "./delivery";
import type { ContactEmail } from "./message";

const email: ContactEmail = {
  subject: "[Vexora] Bug report - VX-ABC123",
  text: "Plain body",
  html: "<p>HTML body</p>",
  replyTo: "ada@example.com",
};

const resendConfig = {
  provider: "resend" as const,
  to: "inbox@gmail.com",
  from: "Vexora Contact <hi@example.com>",
  apiKey: "re_test",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Resend delivery", () => {
  it("builds the API payload with reply_to set to the sender", () => {
    expect(buildResendPayload(email, resendConfig)).toEqual({
      from: "Vexora Contact <hi@example.com>",
      to: ["inbox@gmail.com"],
      reply_to: "ada@example.com",
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
  });

  it("posts the message to Resend with bearer auth", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await sendContactEmail(email, resendConfig);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer re_test",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: ["inbox@gmail.com"],
      reply_to: "ada@example.com",
    });
  });

  it("throws a short error when Resend rejects the request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("invalid api key", { status: 401 }))
    );

    await expect(sendContactEmail(email, resendConfig)).rejects.toThrow(
      /Resend rejected the message \(401\)/
    );
  });
});
