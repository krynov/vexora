import { describe, expect, it } from "vitest";
import { buildMimeMessage, formatMailbox } from "./smtp";

function decodeBase64Body(message: string, contentType: string): string {
  const start = message.indexOf(`Content-Type: ${contentType}`);
  expect(start).toBeGreaterThan(-1);
  const afterHeaders = message.indexOf("\r\n\r\n", start);
  const nextBoundary = message.indexOf("--vexora-alt-", afterHeaders);
  const encoded = message.slice(afterHeaders + 4, nextBoundary).replace(/\r\n/g, "");
  return Buffer.from(encoded, "base64").toString("utf8");
}

describe("formatMailbox", () => {
  it("quotes ASCII display names and encodes non-ASCII ones", () => {
    expect(formatMailbox("Vexora Contact", "hi@example.com")).toBe(
      '"Vexora Contact" <hi@example.com>'
    );
    expect(formatMailbox('Ada "Countess"', "ada@example.com")).toBe(
      '"Ada \\"Countess\\"" <ada@example.com>'
    );
    expect(formatMailbox("Über", "hi@example.com")).toMatch(
      /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <hi@example\.com>$/
    );
    expect(formatMailbox("   ", "hi@example.com")).toBe("hi@example.com");
  });
});

describe("buildMimeMessage", () => {
  const base = {
    from: '"Vexora Contact" <hi@example.com>',
    to: "inbox@gmail.com",
    replyTo: "ada@example.com",
    subject: "[Vexora] Bug report - VX-ABC123",
    text: "Plain body\nsecond line",
    html: "<p>HTML body</p>",
  };

  it("renders standard headers and a multipart alternative body", () => {
    const message = buildMimeMessage({
      ...base,
      date: new Date("2026-12-23T10:00:00Z"),
      messageId: "<fixed@example.com>",
    });

    expect(message).toContain("From: \"Vexora Contact\" <hi@example.com>\r\n");
    expect(message).toContain("To: inbox@gmail.com\r\n");
    expect(message).toContain("Reply-To: ada@example.com\r\n");
    expect(message).toContain("Subject: [Vexora] Bug report - VX-ABC123\r\n");
    expect(message).toContain("Date: Wed, 23 Dec 2026 10:00:00 GMT\r\n");
    expect(message).toContain("Message-ID: <fixed@example.com>\r\n");
    expect(message).toContain('Content-Type: multipart/alternative; boundary="vexora-alt-');
    expect(message.endsWith("\r\n")).toBe(true);

    expect(decodeBase64Body(message, "text/plain")).toBe(base.text);
    expect(decodeBase64Body(message, "text/html")).toBe(base.html);
  });

  it("strips header injection attempts from every header", () => {
    const message = buildMimeMessage({
      ...base,
      subject: "Hello\r\nBcc: victim@example.com",
      replyTo: "ada@example.com\r\nX-Evil: 1",
    });

    const headerBlock = message.split("\r\n\r\n")[0];
    expect(headerBlock).toContain("Subject: Hello Bcc: victim@example.com\r\n");
    expect(headerBlock).toContain("Reply-To: ada@example.com X-Evil: 1\r\n");
    expect(headerBlock).not.toMatch(/\r\nBcc:/);
    expect(headerBlock).not.toMatch(/\r\nX-Evil:/);
  });

  it("encodes non-ASCII subjects as UTF-8 encoded words", () => {
    const message = buildMimeMessage({ ...base, subject: "Héllo — Vexora" });
    const subjectLine = message.split("\r\n").find((line) => line.startsWith("Subject: "));
    expect(subjectLine).toMatch(/^Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
    const encoded = subjectLine!.replace("Subject: =?UTF-8?B?", "").replace("?=", "");
    expect(Buffer.from(encoded, "base64").toString("utf8")).toBe("Héllo — Vexora");
  });
});
