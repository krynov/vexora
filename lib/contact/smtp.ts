import { randomBytes } from "node:crypto";
import net from "node:net";
import tls from "node:tls";

/**
 * Minimal SMTP client used for Gmail App Password delivery. It deliberately
 * supports only what Gmail needs (implicit TLS on 465 or STARTTLS on 587,
 * AUTH PLAIN/LOGIN) so the project doesn't need a mail dependency on Vercel.
 */

const CRLF = "\r\n";
const DEFAULT_TIMEOUT_MS = 12_000;

export interface SmtpOptions {
  host: string;
  port: number;
  user: string;
  pass: string;
  timeoutMs?: number;
}

export interface OutgoingMail {
  /** Header From value, e.g. `Vexora Contact <you@gmail.com>`. */
  from: string;
  /** Bare envelope sender address used in MAIL FROM. */
  envelopeFrom: string;
  /** Bare recipient address used in RCPT TO. */
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\0/g, "").trim();
}

function isAscii(value: string): boolean {
  // Printable ASCII only (no control characters left after stripHeaderBreaks).
  return /^[\x20-\x7e]*$/.test(value);
}

function encodeWord(value: string): string {
  const clean = stripHeaderBreaks(value);
  if (!clean) return "";
  if (isAscii(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

export function formatMailbox(name: string, email: string): string {
  const address = stripHeaderBreaks(email);
  const cleanName = stripHeaderBreaks(name);
  if (!cleanName) return address;
  const display = isAscii(cleanName)
    ? `"${cleanName.replace(/(["\\])/g, "\\$1")}"`
    : `=?UTF-8?B?${Buffer.from(cleanName, "utf8").toString("base64")}?=`;
  return `${display} <${address}>`;
}

function base64Body(value: string): string {
  const encoded = Buffer.from(value, "utf8").toString("base64");
  return encoded.replace(/.{1,76}/g, `$&${CRLF}`).trimEnd();
}

export interface MimeInput {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
  date?: Date;
  messageId?: string;
}

export function buildMimeMessage(input: MimeInput): string {
  const boundary = `vexora-alt-${randomBytes(12).toString("hex")}`;
  const fromDomain = input.from.match(/@([^>\s]+)/)?.[1] ?? "";
  const domain = /^[a-z0-9.-]+$/i.test(fromDomain) ? fromDomain : "vexora-audit.vercel.app";
  const messageId = input.messageId ?? `<${randomBytes(12).toString("hex")}@${domain}>`;

  const headers = [
    `From: ${stripHeaderBreaks(input.from)}`,
    `To: ${stripHeaderBreaks(input.to)}`,
    `Reply-To: ${stripHeaderBreaks(input.replyTo)}`,
    `Subject: ${encodeWord(input.subject)}`,
    `Date: ${(input.date ?? new Date()).toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  return [
    ...headers,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Body(input.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Body(input.html),
    `--${boundary}--`,
    "",
  ].join(CRLF);
}

interface SmtpResponse {
  code: number;
  text: string;
}

class SmtpSession {
  private socket: net.Socket;
  private buffer = "";
  private currentLines: string[] = [];
  private responses: SmtpResponse[] = [];
  private pending: Array<{
    resolve: (response: SmtpResponse) => void;
    reject: (error: Error) => void;
  }> = [];
  private failure: Error | null = null;

  constructor(socket: net.Socket) {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", this.onData);
    socket.on("error", this.onError);
    socket.on("close", this.onClose);
  }

  detach(): void {
    this.socket.off("data", this.onData);
    this.socket.off("error", this.onError);
    this.socket.off("close", this.onClose);
  }

  private onData = (chunk: Buffer | string): void => {
    this.buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    let newline = this.buffer.indexOf(CRLF);
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + CRLF.length);
      this.currentLines.push(line);
      const match = /^(\d{3})([ -])/.exec(line);
      if (match && match[2] === " ") {
        const response: SmtpResponse = {
          code: Number(match[1]),
          text: this.currentLines.join("\n"),
        };
        this.currentLines = [];
        const waiter = this.pending.shift();
        if (waiter) waiter.resolve(response);
        else this.responses.push(response);
      }
      newline = this.buffer.indexOf(CRLF);
    }
  };

  private onError = (error: Error): void => {
    this.fail(error instanceof Error ? error : new Error("SMTP connection error."));
  };

  private onClose = (): void => {
    this.fail(new Error("SMTP connection closed unexpectedly."));
  };

  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    const waiters = this.pending.splice(0);
    for (const waiter of waiters) waiter.reject(error);
  }

  write(data: string): void {
    if (this.failure) throw this.failure;
    this.socket.write(data);
  }

  next(): Promise<SmtpResponse> {
    const queued = this.responses.shift();
    if (queued) return Promise.resolve(queued);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<SmtpResponse>((resolve, reject) => {
      this.pending.push({ resolve, reject });
    });
  }

  /** Read a response that was not triggered by one of our commands. */
  async expect(expected: number[], context: string): Promise<SmtpResponse> {
    const response = await this.next();
    if (!expected.includes(response.code)) {
      const lastLine = response.text.split("\n").pop() ?? "";
      throw new Error(`${context} (${response.code}): ${lastLine}`);
    }
    return response;
  }

  async command(line: string, expected: number[]): Promise<SmtpResponse> {
    this.write(`${line}${CRLF}`);
    const response = await this.next();
    if (!expected.includes(response.code)) {
      const lastLine = response.text.split("\n").pop() ?? "";
      throw new Error(`SMTP rejected the request (${response.code}): ${lastLine}`);
    }
    return response;
  }

  end(): void {
    this.detach();
    this.socket.end();
  }

  destroy(): void {
    this.detach();
    this.socket.destroy();
  }
}

function waitForConnect(socket: net.Socket, secure: boolean): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const event = secure ? "secureConnect" : "connect";
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      socket.off(event, onReady);
      socket.off("error", onError);
    };
    socket.once(event, onReady);
    socket.once("error", onError);
  });
}

function upgradeToTls(socket: net.Socket, host: string, timeoutMs: number): Promise<tls.TLSSocket> {
  return new Promise<tls.TLSSocket>((resolve, reject) => {
    const tlsSocket = tls.connect({ socket, servername: host });
    const timer = setTimeout(() => {
      tlsSocket.destroy();
      cleanup();
      reject(new Error("SMTP TLS handshake timed out."));
    }, timeoutMs);
    const onReady = () => {
      cleanup();
      resolve(tlsSocket);
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      clearTimeout(timer);
      tlsSocket.off("secureConnect", onReady);
      tlsSocket.off("error", onError);
    };
    tlsSocket.once("secureConnect", onReady);
    tlsSocket.once("error", onError);
  });
}

function getCapabilities(response: SmtpResponse): string {
  return response.text.toUpperCase();
}

function dotStuff(message: string): string {
  return message
    .split(CRLF)
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join(CRLF);
}

export interface SmtpHooks {
  connect(options: {
    host: string;
    port: number;
    secure: boolean;
    timeoutMs: number;
  }): Promise<net.Socket>;
  upgrade(socket: net.Socket, host: string, timeoutMs: number): Promise<net.Socket>;
}

const defaultHooks: SmtpHooks = {
  async connect({ host, port, secure, timeoutMs }) {
    const socket: net.Socket = secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    socket.setTimeout(timeoutMs, () => {
      socket.destroy(new Error("SMTP connection timed out."));
    });
    await waitForConnect(socket, secure);
    return socket;
  },
  upgrade: upgradeToTls,
};

function armTimeout(socket: net.Socket, timeoutMs: number): void {
  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error("SMTP connection timed out."));
  });
}

export async function sendMailViaSmtp(
  options: SmtpOptions,
  mail: OutgoingMail,
  hooks: SmtpHooks = defaultHooks
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // Port 465 is implicit TLS: the 220 greeting only arrives after the TLS
  // handshake. Every other port (Gmail's 587) starts in plaintext and is
  // upgraded with STARTTLS before credentials are sent.
  const secure = options.port === 465;

  let socket = await hooks.connect({
    host: options.host,
    port: options.port,
    secure,
    timeoutMs,
  });
  armTimeout(socket, timeoutMs);
  let session = new SmtpSession(socket);

  try {
    // Both connection types open with the server's unsolicited 220 greeting.
    // Consume it before EHLO so it is never mistaken for a command reply.
    await session.expect([220], "SMTP server did not accept the connection");
    let ehlo = await session.command("EHLO vexora-audit.vercel.app", [250]);

    if (!secure) {
      await session.command("STARTTLS", [220]);
      session.detach();
      socket.setTimeout(0);
      socket = await hooks.upgrade(socket, options.host, timeoutMs);
      armTimeout(socket, timeoutMs);
      session = new SmtpSession(socket);
      // After STARTTLS the server does not send another banner; RFC 3207 says
      // the client immediately re-issues EHLO over the secured channel.
      ehlo = await session.command("EHLO vexora-audit.vercel.app", [250]);
    }

    const authCapabilities = getCapabilities(ehlo);
    const plainToken = Buffer.from(`\0${options.user}\0${options.pass}`, "utf8").toString(
      "base64"
    );

    if (authCapabilities.includes("AUTH") && authCapabilities.includes("PLAIN")) {
      await session.command(`AUTH PLAIN ${plainToken}`, [235]);
    } else if (authCapabilities.includes("LOGIN")) {
      await session.command("AUTH LOGIN", [334]);
      await session.command(Buffer.from(options.user, "utf8").toString("base64"), [334]);
      await session.command(Buffer.from(options.pass, "utf8").toString("base64"), [235]);
    } else {
      await session.command(`AUTH PLAIN ${plainToken}`, [235]);
    }

    await session.command(`MAIL FROM:<${mail.envelopeFrom}>`, [250]);
    await session.command(`RCPT TO:<${mail.to}>`, [250, 251]);
    await session.command("DATA", [354]);

    const raw = buildMimeMessage({
      from: mail.from,
      to: mail.to,
      replyTo: mail.replyTo,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    const envelope = dotStuff(raw.endsWith(CRLF) ? raw : `${raw}${CRLF}`);
    session.write(`${envelope}.${CRLF}`);
    const accepted = await session.next();
    if (accepted.code !== 250) {
      const lastLine = accepted.text.split("\n").pop() ?? "";
      throw new Error(`SMTP rejected the message (${accepted.code}): ${lastLine}`);
    }

    await session.command("QUIT", [221]).catch(() => {});
    session.end();
  } catch (error) {
    session.destroy();
    throw error;
  }
}
