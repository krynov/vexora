import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const sessionState = vi.hoisted(() => ({
  value: { status: "ready", session: null } as {
    status: string;
    session: { name?: string; email: string; emailVerified?: boolean } | null;
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: function MockLink({
      href,
      children,
      ...rest
    }: {
      href: string | { pathname?: string };
      children?: React.ReactNode;
      [key: string]: unknown;
    }) {
      for (const key of ["prefetch", "replace", "scroll", "shallow", "passHref", "legacyBehavior"]) {
        delete rest[key];
      }
      return React.createElement(
        "a",
        { href: typeof href === "string" ? href : (href?.pathname ?? "#"), ...rest },
        children
      );
    },
  };
});

vi.mock("@/components/use-session", () => ({
  useSession: () => sessionState.value,
}));

vi.mock("@/lib/auth/use-auth-mode", () => ({
  useAuthMode: () => ({ checking: false, real: false, provider: null }),
}));

import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { TrackingLookup } from "@/components/tracking-lookup";

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
}

describe("landing header navigation", () => {
  it("renders only Pricing, Guide, Sign in and Run free audit when signed out", () => {
    sessionState.value = { status: "ready", session: null };
    const html = renderToStaticMarkup(createElement(SiteNav));

    expect(hrefs(html)).toEqual(["/", "/pricing", "/methodology", "/sign-in", "/#audit"]);
    expect(html).toContain(">Pricing<");
    expect(html).toContain(">Guide<");
    expect(html).toContain(">Sign in<");
    expect(html).toContain("Run free audit");

    // Extra top-level tabs/links were removed from the header.
    for (const removed of [
      "Saved reports",
      "Methodology",
      "What we check",
      "Compare",
      "Features",
      "Dashboard",
      "Settings",
      "Sign out",
    ]) {
      expect(html).not.toContain(`>${removed}<`);
    }
    expect(html).not.toContain('href="/dashboard"');
    expect(html).not.toContain('href="/settings"');
    expect(html).not.toContain('href="/reports"');
  });

  it("swaps Sign in for the account menu when a session is active", () => {
    sessionState.value = {
      status: "ready",
      session: { name: "Ada Lovelace", email: "ada@example.com", emailVerified: true },
    };
    const html = renderToStaticMarkup(createElement(SiteNav));

    expect(html).not.toContain(">Sign in<");
    expect(html).not.toContain('href="/sign-in"');
    expect(html).toContain('aria-label="Account menu for ada@example.com"');
    expect(hrefs(html)).toEqual(["/", "/pricing", "/methodology", "/#audit"]);
    expect(html).toContain("Run free audit");

    sessionState.value = { status: "ready", session: null };
  });
});

describe("minimal footer + tracking lookup", () => {
  it("renders brand blurb, lookup control, legal links and back-to-top", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter));

    expect(html).toContain("Tracking / Reference ID");
    expect(html).toContain('placeholder="vx_... or VX-XXXXXX"');
    expect(html).toContain("Look up");
    expect(html).toContain("Open a shared scorecard by tracking ID, or track a contact ticket.");
    expect(html).toContain("Privacy-first by design");
    expect(html).toContain("Read-only scans");

    const footerHrefs = hrefs(html);
    expect(footerHrefs).toEqual(
      expect.arrayContaining([
        "/privacy",
        "/terms",
        "/contact",
        "https://github.com/krynov/vexora",
      ])
    );
    expect(footerHrefs).not.toContain("/pricing");
    expect(footerHrefs).not.toContain("/methodology");
    expect(footerHrefs).not.toContain("/dashboard");
    expect(footerHrefs).not.toContain("/settings");
    expect(html).toContain("Back to top");
    expect(html).toContain("All rights reserved");
  });

  it("renders the lookup form with accessible label, input and submit button", () => {
    const html = renderToStaticMarkup(createElement(TrackingLookup));
    expect(html).toContain("<form");
    expect(html).toContain("<label");
    expect(html).toContain("Tracking / Reference ID");
    expect(html).toContain('name="reference"');
    expect(html).toContain('type="submit"');
    expect(html).toContain("vx_... or VX-XXXXXX");
    expect(html).toContain("vx_...");
  });
});

describe("landing hero visual preservation", () => {
  it("keeps the autumn/forest hero layers and preload without the bg-grid artifact", () => {
    const page = source("app/page.tsx");
    const css = source("app/globals.css");

    expect(page).toContain('preload("/hero-autumn.jpg", { as: "image", fetchPriority: "high" })');
    expect(page).toContain('className="hero-forest"');
    expect(page).toContain('className="hero-forest-veil"');
    expect(page).not.toContain("bg-grid");

    expect(css).toContain(".hero-forest {");
    expect(css).toContain(".hero-forest-veil {");
    expect(css).toContain('url("/hero-autumn.jpg")');
    expect(css).not.toContain(".bg-grid");
    expect(css).not.toMatch(/background-size:\s*56px 56px/);
  });

  it("keeps the top nav source limited to the four intended controls", () => {
    const nav = source("components/site-nav.tsx");
    expect(nav).toContain('label: "Pricing", href: "/pricing"');
    expect(nav).toContain('label: "Guide", href: "/methodology"');
    expect(nav).toContain("Sign in");
    expect(nav).toContain("Run free audit");
    for (const removed of ["Saved reports", "What we check", "Compare", "Features", "/reports"]) {
      expect(nav).not.toContain(removed);
    }
  });
});
