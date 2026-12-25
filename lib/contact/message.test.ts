import { describe, expect, it } from "vitest";
import {
  CONTACT_TOPICS,
  buildContactEmail,
  contactTopicLabel,
  createContactReference,
  escapeHtml,
  isHoneypotFilled,
  sanitizeMessage,
  sanitizeSingleLine,
  validateContactInput,
} from "./message";

const validInput = {
  name: "  Ada Lovelace  ",
  email: "Ada@Example.com",
  topic: "bug",
  message: "The audit page returns a 500 error when I submit a URL.",
  auditUrl: "example.com/report",
};

describe("contact topics", () => {
  it("defines the quick topics in order, including plan upgrades", () => {
    expect(CONTACT_TOPICS.map((topic) => topic.label)).toEqual([
      "Bug report",
      "Security report",
      "Plan upgrade",
      "Pro access",
      "General",
    ]);
    expect(contactTopicLabel("pro")).toBe("Pro access");
    expect(contactTopicLabel("upgrade")).toBe("Plan upgrade");
  });
});

describe("contact validation", () => {
  it("normalises a valid message", () => {
    const result = validateContactInput(validInput);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      topic: "bug",
      topicLabel: "Bug report",
      message: validInput.message,
      auditUrl: "https://example.com/report",
    });
  });

  it("defaults an omitted topic to General and keeps a blank URL empty", () => {
    const result = validateContactInput({
      name: "Ada",
      email: "ada@example.com",
      message: "Hello there, just checking in.",
      auditUrl: "   ",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.topic).toBe("general");
    expect(result.value.auditUrl).toBe("");
  });

  it.each([
    [{ ...validInput, name: "   " }, "name"],
    [{ ...validInput, email: "not-an-email" }, "email"],
    [{ ...validInput, topic: "unknown" }, "topic"],
    [{ ...validInput, message: "short" }, "message"],
    [{ ...validInput, message: "x".repeat(5_001) }, "message"],
    [{ ...validInput, auditUrl: "javascript:alert(1)" }, "auditUrl"],
    [{ ...validInput, auditUrl: "https://" }, "auditUrl"],
  ])("rejects invalid input (%#)", (input, field) => {
    const result = validateContactInput(input);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.field).toBe(field);
  });
});

describe("contact sanitisation", () => {
  it("strips control characters and collapses single-line values", () => {
    expect(sanitizeSingleLine("Ada\r\nBcc: evil@example.com", 80)).toBe(
      "Ada Bcc: evil@example.com"
    );
    expect(sanitizeSingleLine("  a\u0000b\t c  ", 80)).toBe("a b c");
    expect(sanitizeSingleLine("abcdef", 3)).toBe("abc");
    expect(sanitizeSingleLine(42, 80)).toBe("");
  });

  it("keeps paragraph breaks in messages but removes other control characters", () => {
    expect(sanitizeMessage("line one\r\n\r\nline two\u0007", 5_000)).toBe(
      "line one\n\nline two"
    );
  });

  it("detects filled honeypot fields", () => {
    expect(isHoneypotFilled({ website: "https://spam.example" })).toBe(true);
    expect(isHoneypotFilled({ company: "Bot Inc" })).toBe(true);
    expect(isHoneypotFilled({ website: "   " })).toBe(false);
    expect(isHoneypotFilled({})).toBe(false);
  });

  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>alert("x") & 'y'</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;"
    );
  });
});

describe("contact email", () => {
  it("creates uppercase VX references", () => {
    const a = createContactReference();
    const b = createContactReference();
    expect(a).toMatch(/^VX-[0-9A-F]{6}$/);
    expect(b).toMatch(/^VX-[0-9A-F]{6}$/);
  });

  it("builds subject, plain text, escaped HTML and reply-to", () => {
    const validation = validateContactInput({
      ...validInput,
      name: "Ada <script>",
      message: "Line one\nLine <b>two</b>",
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const email = buildContactEmail(validation.value, "VX-ABC123");
    expect(email.subject).toBe("[Vexora] Bug report - VX-ABC123");
    expect(email.replyTo).toBe("ada@example.com");
    expect(email.text).toContain("Reference: VX-ABC123");
    expect(email.text).toContain("Audit or report URL: https://example.com/report");
    expect(email.text).toContain("Line <b>two</b>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;b&gt;two&lt;/b&gt;");
    expect(email.html).toContain("<br />");
    expect(email.html).toContain("VX-ABC123");
  });

  it("marks a missing audit URL as not provided", () => {
    const validation = validateContactInput({ ...validInput, auditUrl: "" });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const email = buildContactEmail(validation.value, "VX-000001");
    expect(email.text).toContain("Audit or report URL: Not provided");
    expect(email.html).toContain("Not provided");
  });
});
