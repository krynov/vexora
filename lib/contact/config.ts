/**
 * Resolve how contact messages are delivered. Both supported providers deliver
 * straight to the configured Gmail inbox:
 *
 * - Resend HTTP API (`RESEND_API_KEY` + a recipient)
 * - Gmail SMTP with an App Password (`GMAIL_USER` + `GMAIL_APP_PASSWORD`)
 *
 * Resend is preferred when both are configured because it avoids maintaining
 * an SMTP session inside a serverless function. Existing variable names are
 * accepted as aliases so an older deployment keeps working unchanged.
 */

export type ContactDeliveryConfig =
  | {
      provider: "resend";
      to: string;
      from: string;
      apiKey: string;
    }
  | {
      provider: "gmail";
      to: string;
      from: string;
      gmailUser: string;
      appPassword: string;
      host: string;
      port: number;
    };

type EnvMap = Record<string, string | undefined>;

const TO_ALIASES = [
  "CONTACT_TO_EMAIL",
  "CONTACT_EMAIL",
  "CONTACT_INBOX",
  "CONTACT_RECIPIENT",
  "SUPPORT_EMAIL",
  "NEXT_PUBLIC_SUPPORT_EMAIL",
  "MAIL_TO",
  "EMAIL_TO",
  "TO_EMAIL",
  "SMTP_TO",
];

const FROM_ALIASES = [
  "CONTACT_FROM_EMAIL",
  "RESEND_FROM_EMAIL",
  "RESEND_FROM",
  "MAIL_FROM",
  "EMAIL_FROM",
  "FROM_EMAIL",
  "SMTP_FROM",
];

const GMAIL_USER_ALIASES = [
  "GMAIL_USER",
  "GMAIL_EMAIL",
  "GMAIL_ADDRESS",
  "EMAIL_USER",
  "SMTP_USER",
  "SMTP_EMAIL",
];

const GMAIL_PASSWORD_ALIASES = [
  "GMAIL_APP_PASSWORD",
  "GMAIL_PASSWORD",
  "GMAIL_APP_PASS",
  "EMAIL_APP_PASSWORD",
  "EMAIL_PASSWORD",
  "EMAIL_PASS",
  "SMTP_PASSWORD",
  "SMTP_PASS",
];

function firstValue(env: EnvMap, names: string[]): string {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return "";
}

function parsePort(value: string): number | null {
  if (!value) return null;
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null;
}

export function readContactConfig(env: EnvMap = process.env): ContactDeliveryConfig | null {
  const gmailUser = firstValue(env, GMAIL_USER_ALIASES);
  const gmailPassword = firstValue(env, GMAIL_PASSWORD_ALIASES);
  const to = firstValue(env, TO_ALIASES) || gmailUser;
  const from = firstValue(env, FROM_ALIASES);
  const resendKey = env.RESEND_API_KEY?.trim() ?? "";

  if (!to) return null;

  if (resendKey) {
    return {
      provider: "resend",
      to,
      from: from || "Vexora Contact <onboarding@resend.dev>",
      apiKey: resendKey,
    };
  }

  if (gmailUser && gmailPassword) {
    return {
      provider: "gmail",
      to,
      from: from || `Vexora Contact <${gmailUser}>`,
      gmailUser,
      appPassword: gmailPassword,
      host: env.SMTP_HOST?.trim() || "smtp.gmail.com",
      port: parsePort(env.SMTP_PORT?.trim() ?? "") ?? 465,
    };
  }

  return null;
}

/** Pull the bare address out of `Name <user@example.com>` or `user@example.com`. */
export function extractEmailAddress(value: string): string {
  const bracketed = value.match(/<([^<>]+)>/);
  return (bracketed ? bracketed[1] : value).trim();
}
