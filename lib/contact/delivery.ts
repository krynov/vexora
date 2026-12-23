import { extractEmailAddress, type ContactDeliveryConfig } from "@/lib/contact/config";
import type { ContactEmail } from "@/lib/contact/message";
import { sendMailViaSmtp } from "@/lib/contact/smtp";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DELIVERY_TIMEOUT_MS = 12_000;

export interface ResendPayload {
  from: string;
  to: string[];
  reply_to: string;
  subject: string;
  text: string;
  html: string;
}

export function buildResendPayload(
  email: ContactEmail,
  config: Extract<ContactDeliveryConfig, { provider: "resend" }>
): ResendPayload {
  return {
    from: config.from,
    to: [config.to],
    reply_to: email.replyTo,
    subject: email.subject,
    text: email.text,
    html: email.html,
  };
}

/**
 * Deliver a contact message to the configured inbox. Throws a short,
 * non-sensitive error when the provider rejects it so the route can return a
 * retryable response without exposing credentials or message contents.
 */
export async function sendContactEmail(
  email: ContactEmail,
  config: ContactDeliveryConfig
): Promise<void> {
  if (config.provider === "resend") {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildResendPayload(email, config)),
      cache: "no-store",
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `Resend rejected the message (${response.status})${
          detail ? `: ${detail.slice(0, 200)}` : ""
        }`
      );
    }
    return;
  }

  const envelopeFrom = extractEmailAddress(config.from) || config.gmailUser;
  const envelopeTo = extractEmailAddress(config.to);
  await sendMailViaSmtp(
    {
      host: config.host,
      port: config.port,
      user: config.gmailUser,
      pass: config.appPassword,
      timeoutMs: DELIVERY_TIMEOUT_MS,
    },
    {
      from: config.from,
      envelopeFrom,
      to: envelopeTo,
      replyTo: email.replyTo,
      subject: email.subject,
      text: email.text,
      html: email.html,
    }
  );
}
