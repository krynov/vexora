import { EventEmitter } from "node:events";
import type net from "node:net";
import { describe, expect, it } from "vitest";
import {
  buildMimeMessage,
  formatMailbox,
  sendMailViaSmtp,
  type OutgoingMail,
  type SmtpHooks,
} from "./smtp";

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

const outgoing: OutgoingMail = {
  from: "Vexora Contact <owner@gmail.com>",
  envelopeFrom: "owner@gmail.com",
  to: "owner@gmail.com",
  replyTo: "ada@example.com",
  subject: "[Vexora] Bug report - VX-ABC123",
  text: "Plain body",
  html: "<p>HTML body</p>",
};

/** In-memory socket that plays back a Gmail-style SMTP conversation. */
class FakeSocket extends EventEmitter {
  tlsActive = false;
  lines: string[] = [];
  dataPayload: string | null = null;
  ended = false;
  destroyed = false;
  private dataMode = false;
  private dataBuffer = "";
  private commandBuffer = "";

  setEncoding(encoding: BufferEncoding) {
    void encoding;
    return this;
  }

  setTimeout(ms: number, callback?: () => void) {
    void ms;
    void callback;
    return this;
  }

  write(chunk: string | Uint8Array): boolean {
    const text = String(chunk);
    if (this.dataMode) {
      this.dataBuffer += text;
      const terminator = this.dataBuffer.indexOf("\r\n.\r\n");
      if (terminator >= 0) {
        this.dataPayload = this.dataBuffer.slice(0, terminator);
        this.dataMode = false;
        this.dataBuffer = "";
        this.sendRaw("250 2.0.0 OK\r\n");
      }
      return true;
    }

    this.commandBuffer += text;
    const lines = this.commandBuffer.split("\r\n");
    this.commandBuffer = lines.pop() ?? "";
    for (const line of lines) {
      this.lines.push(line);
      this.handleCommand(line);
    }
    return true;
  }

  end() {
    this.ended = true;
    this.emit("close");
    return this;
  }

  destroy(error?: Error) {
    if (this.destroyed) return this;
    this.destroyed = true;
    if (error) this.emit("error", error);
    else this.emit("close");
    return this;
  }

  sendRaw(text: string) {
    this.emit("data", text);
  }

  private handleCommand(line: string) {
    const upper = line.toUpperCase();
    if (upper.startsWith("EHLO")) {
      if (this.tlsActive) {
        this.sendRaw(
          "250-smtp.gmail.com at your service\r\n250-AUTH LOGIN PLAIN\r\n250 SIZE 35882577\r\n"
        );
      } else {
        this.sendRaw(
          "250-smtp.gmail.com at your service\r\n250-STARTTLS\r\n250 SIZE 35882577\r\n"
        );
      }
      return;
    }
    if (upper === "STARTTLS") {
      this.sendRaw(this.tlsActive ? "503 Already active\r\n" : "220 2.0.0 Ready to start TLS\r\n");
      return;
    }
    if (upper.startsWith("AUTH PLAIN ")) {
      if (!this.tlsActive) {
        this.sendRaw("530 Must issue STARTTLS first\r\n");
        return;
      }
      const token = line.slice("AUTH PLAIN ".length);
      const decoded = Buffer.from(token, "base64").toString("utf8");
      expect(decoded).toBe("\0owner@gmail.com\0app-pass");
      this.sendRaw("235 2.7.0 Accepted\r\n");
      return;
    }
    if (upper.startsWith("MAIL FROM:")) {
      this.sendRaw(this.tlsActive ? "250 2.1.0 OK\r\n" : "530 Must issue STARTTLS first\r\n");
      return;
    }
    if (upper.startsWith("RCPT TO:")) {
      this.sendRaw("250 2.1.5 OK\r\n");
      return;
    }
    if (upper === "DATA") {
      this.dataMode = true;
      this.sendRaw("354 Go ahead\r\n");
      return;
    }
    if (upper === "QUIT") {
      this.sendRaw("221 2.0.0 Bye\r\n");
      return;
    }
    this.sendRaw("500 Unknown command\r\n");
  }
}

function greetingAfterConnect(socket: FakeSocket, greeting: string): void {
  setTimeout(() => socket.sendRaw(`${greeting}\r\n`), 0);
}

describe("SMTP handshake", () => {
  it("consumes the 220 greeting before sending EHLO on implicit TLS (465)", async () => {
    const socket = new FakeSocket();
    socket.tlsActive = true;
    const hooks: SmtpHooks = {
      async connect() {
        greetingAfterConnect(socket, "220 smtp.gmail.com ESMTP - gsmtp");
        return socket as unknown as net.Socket;
      },
      async upgrade() {
        throw new Error("implicit TLS must not upgrade");
      },
    };

    await sendMailViaSmtp(
      { host: "smtp.gmail.com", port: 465, user: "owner@gmail.com", pass: "app-pass" },
      outgoing,
      hooks
    );

    expect(socket.lines[0]).toBe("EHLO vexora-audit.vercel.app");
    expect(socket.lines.some((line) => line.startsWith("AUTH PLAIN "))).toBe(true);
    expect(socket.lines).toContain("MAIL FROM:<owner@gmail.com>");
    expect(socket.lines).toContain("RCPT TO:<owner@gmail.com>");
    expect(socket.lines).toContain("DATA");
    expect(socket.lines).toContain("QUIT");
    expect(socket.dataPayload).toContain("Reply-To: ada@example.com");
    expect(socket.dataPayload).toContain("Subject: [Vexora] Bug report - VX-ABC123");
    expect(socket.ended).toBe(true);
  });

  it("upgrades port 587 with STARTTLS and sends EHLO on the TLS socket", async () => {
    const plain = new FakeSocket();
    plain.tlsActive = false;
    const secured = new FakeSocket();
    secured.tlsActive = true;
    let upgradedHost = "";

    const hooks: SmtpHooks = {
      async connect() {
        greetingAfterConnect(plain, "220 smtp.gmail.com ESMTP - gsmtp");
        return plain as unknown as net.Socket;
      },
      async upgrade(socket, host) {
        expect(socket).toBe(plain);
        upgradedHost = host;
        return secured as unknown as net.Socket;
      },
    };

    await sendMailViaSmtp(
      { host: "smtp.gmail.com", port: 587, user: "owner@gmail.com", pass: "app-pass" },
      outgoing,
      hooks
    );

    expect(upgradedHost).toBe("smtp.gmail.com");
    expect(plain.lines).toEqual(["EHLO vexora-audit.vercel.app", "STARTTLS"]);
    expect(secured.lines[0]).toBe("EHLO vexora-audit.vercel.app");
    expect(secured.lines.some((line) => line.startsWith("AUTH PLAIN "))).toBe(true);
    expect(secured.lines).toContain("DATA");
    expect(secured.dataPayload).toContain("Reply-To: ada@example.com");
    expect(secured.ended).toBe(true);
  });

  it("reports a rejected greeting without sending any SMTP command", async () => {
    const socket = new FakeSocket();
    socket.tlsActive = true;
    const hooks: SmtpHooks = {
      async connect() {
        greetingAfterConnect(socket, "421 4.7.0 Try again later");
        return socket as unknown as net.Socket;
      },
      async upgrade() {
        throw new Error("should not upgrade");
      },
    };

    await expect(
      sendMailViaSmtp(
        { host: "smtp.gmail.com", port: 465, user: "owner@gmail.com", pass: "app-pass" },
        outgoing,
        hooks
      )
    ).rejects.toThrow(/did not accept the connection \(421\)/);
    expect(socket.lines).toEqual([]);
  });
});
