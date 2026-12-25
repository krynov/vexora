/**
 * Pure contact-form helpers shared by the browser form and the server route.
 * Keeping validation, sanitisation and email rendering here means both sides
 * agree on limits and the server never logs or forwards raw user markup.
 */

export const CONTACT_TOPICS = [
  { id: "bug", label: "Bug report" },
  { id: "security", label: "Security report" },
  { id: "upgrade", label: "Plan upgrade" },
  { id: "pro", label: "Pro access" },
  { id: "general", label: "General" },
] as const;

export type ContactTopicId = (typeof CONTACT_TOPICS)[number]["id"];

export const DEFAULT_CONTACT_TOPIC: ContactTopicId = "general";

export const CONTACT_LIMITS = {
  name: 80,
  email: 254,
  message: 5_000,
  auditUrl: 2_048,
} as const;

const MIN_MESSAGE_LENGTH = 10;

const TOPIC_IDS = new Set<string>(CONTACT_TOPICS.map((topic) => topic.id));

export function isContactTopic(value: unknown): value is ContactTopicId {
  return typeof value === "string" && TOPIC_IDS.has(value);
}

export function contactTopicLabel(id: ContactTopicId): string {
  return CONTACT_TOPICS.find((topic) => topic.id === id)?.label ?? "General";
}

/** Collapse control characters and newlines so a value is safe in a header. */
export function sanitizeSingleLine(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Keep paragraph breaks while stripping control characters and excess. */
export function sanitizeMessage(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

export interface ContactMessage {
  name: string;
  email: string;
  topic: ContactTopicId;
  topicLabel: string;
  message: string;
  auditUrl: string;
}

export type ContactField = "name" | "email" | "topic" | "message" | "auditUrl";

export type ContactValidation =
  | { ok: true; value: ContactMessage }
  | { ok: false; error: string; field: ContactField };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AuditUrlResult =
  | { ok: true; value: string }
  | { ok: false; error: string; field: ContactField };

function normaliseAuditUrl(value: unknown): AuditUrlResult {
  const raw = sanitizeSingleLine(value, CONTACT_LIMITS.auditUrl + 1);
  if (!raw) return { ok: true, value: "" };
  if (raw.length > CONTACT_LIMITS.auditUrl) {
    return { ok: false, error: "That audit URL is too long.", field: "auditUrl" };
  }

  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        error: "Enter a valid http(s) URL or leave the field blank.",
        field: "auditUrl",
      };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: "Enter a valid http(s) URL or leave the field blank.",
      field: "auditUrl",
    };
  }
}

export function validateContactInput(raw: Record<string, unknown>): ContactValidation {
  const rawName = typeof raw.name === "string" ? raw.name : "";
  const name = sanitizeSingleLine(raw.name, CONTACT_LIMITS.name);
  if (!name) return { ok: false, error: "Enter your name.", field: "name" };
  if (rawName.trim().length > CONTACT_LIMITS.name) {
    return {
      ok: false,
      error: `Keep your name under ${CONTACT_LIMITS.name} characters.`,
      field: "name",
    };
  }

  const email = sanitizeSingleLine(raw.email, CONTACT_LIMITS.email + 1).toLowerCase();
  if (!email) return { ok: false, error: "Enter your email address.", field: "email" };
  if (email.length > CONTACT_LIMITS.email || !EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      error: "Enter a valid email address so we can reply.",
      field: "email",
    };
  }

  let topic: ContactTopicId = DEFAULT_CONTACT_TOPIC;
  if (raw.topic !== undefined && raw.topic !== null && raw.topic !== "") {
    if (!isContactTopic(raw.topic)) {
      return { ok: false, error: "Choose a topic from the list.", field: "topic" };
    }
    topic = raw.topic;
  }

  const rawMessage = typeof raw.message === "string" ? raw.message : "";
  if (rawMessage.trim().length > CONTACT_LIMITS.message) {
    return {
      ok: false,
      error: `Keep your message under ${CONTACT_LIMITS.message.toLocaleString("en-US")} characters.`,
      field: "message",
    };
  }
  const message = sanitizeMessage(raw.message, CONTACT_LIMITS.message);
  if (!message) return { ok: false, error: "Write a message so we know how to help.", field: "message" };
  if (message.length < MIN_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Write a slightly longer message (at least ${MIN_MESSAGE_LENGTH} characters).`,
      field: "message",
    };
  }

  const auditUrl = normaliseAuditUrl(raw.auditUrl);
  if (!auditUrl.ok) return auditUrl;

  return {
    ok: true,
    value: {
      name,
      email,
      topic,
      topicLabel: contactTopicLabel(topic),
      message,
      auditUrl: auditUrl.value,
    },
  };
}

/**
 * Honeypot fields are hidden from humans. A filled value means an automated
 * submission, which the route answers with a harmless success and no email.
 */
export function isHoneypotFilled(raw: Record<string, unknown>): boolean {
  return ["website", "company", "honeypot"].some((field) => {
    const value = raw[field];
    return typeof value === "string" && value.trim().length > 0;
  });
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function createContactReference(): string {
  const bytes = new Uint8Array(3);
  globalThis.crypto.getRandomValues(bytes);
  return `VX-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

export interface ContactEmail {
  subject: string;
  text: string;
  html: string;
  /** Where a direct reply from the inbox should go. */
  replyTo: string;
}

export function buildContactEmail(message: ContactMessage, reference: string): ContactEmail {
  const subject = `[Vexora] ${message.topicLabel} - ${reference}`;
  const auditLine = message.auditUrl || "Not provided";

  const text = [
    `Reference: ${reference}`,
    "",
    `Name: ${message.name}`,
    `Email: ${message.email}`,
    `Topic: ${message.topicLabel}`,
    `Audit or report URL: ${auditLine}`,
    "",
    "Message:",
    message.message,
    "",
    `Reply directly to this email to answer ${message.name} <${message.email}>.`,
  ].join("\n");

  const htmlMessage = escapeHtml(message.message).replace(/\n/g, "<br />");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f7f9;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:24px;">
      <p style="margin:0 0 4px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;">Vexora contact</p>
      <h1 style="margin:0 0 16px;font-size:20px;line-height:28px;color:#111827;">${escapeHtml(
        message.topicLabel
      )}</h1>
      <p style="margin:0 0 20px;font-size:13px;color:#4b5563;">Reference <strong style="color:#111827;">${escapeHtml(
        reference
      )}</strong></p>
      <table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px;line-height:21px;">
        <tr>
          <td style="padding:4px 0;color:#6b7280;width:130px;">Name</td>
          <td style="padding:4px 0;color:#111827;">${escapeHtml(message.name)}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;color:#6b7280;">Email</td>
          <td style="padding:4px 0;color:#111827;">${escapeHtml(message.email)}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;color:#6b7280;">Audit or report URL</td>
          <td style="padding:4px 0;color:#111827;word-break:break-all;">${escapeHtml(
            auditLine
          )}</td>
        </tr>
      </table>
      <div style="margin-top:20px;padding-top:20px;border-top:1px solid #e5e7eb;font-size:14px;line-height:22px;color:#111827;">
        ${htmlMessage}
      </div>
      <p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#6b7280;">
        Reply directly to this email to answer ${escapeHtml(message.name)} &lt;${escapeHtml(
          message.email
        )}&gt;.
      </p>
    </div>
  </body>
</html>`;

  return { subject, text, html, replyTo: message.email };
}
