import { describe, expect, it } from "vitest";
import { extractEmailAddress, readContactConfig } from "./config";

describe("readContactConfig", () => {
  it("returns null when no provider or inbox is configured", () => {
    expect(readContactConfig({})).toBeNull();
    expect(readContactConfig({ NEXT_PUBLIC_SUPPORT_EMAIL: "inbox@gmail.com" })).toBeNull();
    expect(readContactConfig({ GMAIL_USER: "inbox@gmail.com" })).toBeNull();
  });

  it("prefers Resend and uses the public support inbox as recipient", () => {
    const config = readContactConfig({
      RESEND_API_KEY: "re_test",
      NEXT_PUBLIC_SUPPORT_EMAIL: "inbox@gmail.com",
    });
    expect(config).toEqual({
      provider: "resend",
      to: "inbox@gmail.com",
      from: "Vexora Contact <onboarding@resend.dev>",
      apiKey: "re_test",
    });
  });

  it("honours CONTACT_TO_EMAIL and sender overrides", () => {
    const config = readContactConfig({
      RESEND_API_KEY: "re_test",
      NEXT_PUBLIC_SUPPORT_EMAIL: "public@gmail.com",
      CONTACT_TO_EMAIL: "inbox@gmail.com",
      CONTACT_FROM_EMAIL: "Vexora Contact <hi@vexora-audit.vercel.app>",
    });
    expect(config).toMatchObject({
      provider: "resend",
      to: "inbox@gmail.com",
      from: "Vexora Contact <hi@vexora-audit.vercel.app>",
    });
  });

  it("falls back to Gmail SMTP with App Password aliases", () => {
    const config = readContactConfig({
      GMAIL_EMAIL: "owner@gmail.com",
      SMTP_PASSWORD: "app-password",
    });
    expect(config).toEqual({
      provider: "gmail",
      to: "owner@gmail.com",
      from: "Vexora Contact <owner@gmail.com>",
      gmailUser: "owner@gmail.com",
      appPassword: "app-password",
      host: "smtp.gmail.com",
      port: 465,
    });
  });

  it("supports SMTP host/port overrides and ignores invalid ports", () => {
    expect(
      readContactConfig({
        GMAIL_USER: "owner@gmail.com",
        GMAIL_APP_PASSWORD: "pass",
        SMTP_HOST: "smtp.example.com",
        SMTP_PORT: "587",
      })
    ).toMatchObject({ host: "smtp.example.com", port: 587 });

    expect(
      readContactConfig({
        GMAIL_USER: "owner@gmail.com",
        GMAIL_APP_PASSWORD: "pass",
        SMTP_PORT: "not-a-port",
      })
    ).toMatchObject({ port: 465 });
  });
});

describe("extractEmailAddress", () => {
  it("reads the bare address from a mailbox header", () => {
    expect(extractEmailAddress("Vexora Contact <hi@example.com>")).toBe("hi@example.com");
    expect(extractEmailAddress("  hi@example.com  ")).toBe("hi@example.com");
  });
});
