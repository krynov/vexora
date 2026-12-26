import { describe, expect, it } from "vitest";
import {
  apiRateLimitForPlan,
  contactUpgradeHref,
  dailyAuditLimit,
  DAY_MS,
  DEFAULT_PLAN_RECORD,
  getCheckoutLinks,
  getPlan,
  isPlanId,
  normalizePlanId,
  normalizePlanRecord,
  parsePlanExpiry,
  planPeriodEnd,
  PLAN_ACCESS_DAYS,
  PLAN_LIMITS,
  PLANS,
  safeCheckoutUrl,
  sanitizeBillingProvider,
} from "./config";

describe("plan catalogue", () => {
  it("defines Free, Standard and Pro in order with the requested pricing", () => {
    expect(PLANS.map((plan) => plan.id)).toEqual(["free", "growth", "pro"]);
    expect(PLANS.map((plan) => plan.name)).toEqual(["Free", "Standard", "Pro"]);
    expect(PLANS.map((plan) => plan.priceMonthlyUsd)).toEqual([0, 5, 15]);
    expect(PLANS.map((plan) => plan.priceLabel)).toEqual(["$0", "$5.00", "$15.00"]);
    expect(PLANS.map((plan) => plan.popular)).toEqual([false, true, false]);
    expect(PLANS[0].tagline).toBe("Try the full audit engine, no card required.");
    expect(PLANS[1].tagline).toBe("For builders shipping and optimizing regularly.");
    expect(PLANS[2].tagline).toBe("Built for agencies auditing client sites at scale.");
  });

  it("lists the full feature set for each tier", () => {
    expect(PLANS[0].features).toEqual([
      "All scoring categories",
      "Full multi-area deep audit breakdown",
      "Priority fixes with code snippets",
      "Real browser-rendered Lighthouse/CrUX (bring your own Google Cloud key)",
      "2 audits per day, shared across web and API",
      "Saved reports with PDF, JSON and Markdown export",
      "Shareable scorecard and badge",
    ]);
    expect(PLANS[1].features).toEqual([
      "Everything in Free",
      "Competitor head-to-head comparisons",
      "Priority queue for report generation",
      "Developer API access (30 req/min)",
      "30-day access per payment",
      "5 audits per day, shared across web and API",
      "No automatic renewal — add time whenever you pay",
    ]);
    expect(PLANS[2].features).toEqual([
      "Everything in Standard",
      "Bulk audit (up to 20 client URLs)",
      "CSV export for client reporting",
      "Highest-priority queue",
      "Early access to new audit modules",
      "Developer API access (60 req/min)",
      "Priority email/ticket support",
    ]);
    // Every card renders the same number of feature rows so actions line up.
    expect(PLANS.map((plan) => plan.features.length)).toEqual([7, 7, 7]);
  });

  it("enforces the plan limits through pure lookups with safe fallbacks", () => {
    expect(PLAN_LIMITS).toEqual({
      free: { auditsPerDay: 2, apiRequestsPerMinute: 10 },
      growth: { auditsPerDay: 5, apiRequestsPerMinute: 30 },
      pro: { auditsPerDay: 8, apiRequestsPerMinute: 60 },
    });
    expect(dailyAuditLimit("free")).toBe(2);
    expect(dailyAuditLimit("growth")).toBe(5);
    expect(dailyAuditLimit("pro")).toBe(8);
    expect(dailyAuditLimit("unknown")).toBe(2);
    expect(apiRateLimitForPlan("growth")).toBe(30);
    expect(apiRateLimitForPlan("pro")).toBe(60);
    expect(apiRateLimitForPlan(undefined)).toBe(10);
  });

  it("validates and normalises plan ids", () => {
    expect(isPlanId("free")).toBe(true);
    expect(isPlanId(" GROWTH ")).toBe(true);
    expect(isPlanId("pro")).toBe(true);
    expect(isPlanId("enterprise")).toBe(false);
    expect(isPlanId(5)).toBe(false);
    expect(normalizePlanId(" PrO ")).toBe("pro");
    expect(normalizePlanId("bogus")).toBe("free");
    expect(normalizePlanId(null, "growth")).toBe("growth");
    expect(getPlan("growth").name).toBe("Standard");
    expect(getPlan("bogus").id).toBe("free");
  });
});

describe("plan record normalisation", () => {
  const now = Date.UTC(2026, 0, 1, 12, 0, 0);

  it("defaults missing or unreadable records to free", () => {
    expect(normalizePlanRecord(undefined, now)).toEqual(DEFAULT_PLAN_RECORD);
    expect(normalizePlanRecord({}, now)).toMatchObject({
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      billingProvider: "none",
      expired: false,
      expiredPlan: null,
    });
    expect(normalizePlanRecord({ plan: "enterprise" }, now).plan).toBe("free");
  });

  it("keeps active paid plans and reports their expiry", () => {
    const future = now + 10 * DAY_MS;
    expect(
      normalizePlanRecord(
        { plan: "growth", planExpiresAt: future, billingProvider: "LemonSqueezy" },
        now
      )
    ).toEqual({
      plan: "growth",
      storedPlan: "growth",
      planExpiresAt: future,
      billingProvider: "lemonsqueezy",
      expired: false,
      expiredPlan: null,
    });
  });

  it("resolves expired paid plans to free and marks them for cleanup", () => {
    const past = now - 1;
    expect(
      normalizePlanRecord({ plan: "pro", planExpiresAt: past, billingProvider: "manual" }, now)
    ).toEqual({
      plan: "free",
      storedPlan: "pro",
      planExpiresAt: past,
      billingProvider: "manual",
      expired: true,
      expiredPlan: "pro",
    });
    expect(
      normalizePlanRecord({ plan: "growth", planExpiresAt: now }, now).expired
    ).toBe(true);
  });

  it("treats paid plans without an expiry as active", () => {
    expect(normalizePlanRecord({ plan: "pro", planExpiresAt: null }, now)).toMatchObject({
      plan: "pro",
      storedPlan: "pro",
      planExpiresAt: null,
      expired: false,
    });
  });

  it("normalises free plans without retaining an expiry", () => {
    expect(
      normalizePlanRecord({ plan: "free", planExpiresAt: now + DAY_MS }, now)
    ).toMatchObject({
      plan: "free",
      storedPlan: "free",
      planExpiresAt: null,
      expired: false,
    });
  });

  it("parses epoch, ISO and Firestore-like timestamps safely", () => {
    expect(parsePlanExpiry(now)).toBe(now);
    expect(parsePlanExpiry(1_700_000_000)).toBe(1_700_000_000_000);
    expect(parsePlanExpiry(String(now))).toBe(now);
    expect(parsePlanExpiry("2030-01-02T03:04:05.000Z")).toBe(
      Date.UTC(2030, 0, 2, 3, 4, 5)
    );
    expect(parsePlanExpiry({ toMillis: () => now })).toBe(now);
    expect(parsePlanExpiry({ toDate: () => new Date(now) })).toBe(now);
    expect(parsePlanExpiry({ seconds: now / 1_000 })).toBe(now);
    expect(parsePlanExpiry({ _seconds: now / 1_000 })).toBe(now);
    for (const bad of [null, undefined, "", "not a date", 0, -5, {}, [], Number.NaN]) {
      expect(parsePlanExpiry(bad)).toBeNull();
    }
    expect(
      parsePlanExpiry({
        toMillis: () => {
          throw new Error("bad timestamp");
        },
      })
    ).toBeNull();
  });

  it("sanitises billing provider labels", () => {
    expect(sanitizeBillingProvider("Lemon Squeezy")).toBe("lemon_squeezy");
    expect(sanitizeBillingProvider("manual-pk")).toBe("manual-pk");
    expect(sanitizeBillingProvider("", "manual")).toBe("manual");
    expect(sanitizeBillingProvider("bad provider!", "none")).toBe("none");
    expect(sanitizeBillingProvider(null, "manual")).toBe("manual");
  });

  it("computes 30-day paid periods", () => {
    expect(PLAN_ACCESS_DAYS).toBe(30);
    expect(planPeriodEnd(now)).toBe(now + 30 * DAY_MS);
    expect(planPeriodEnd(now, 2)).toBe(now + 2 * DAY_MS);
  });
});

describe("checkout links and upgrade routes", () => {
  const noEnv = {};
  const withEnv = {
    NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL: "https://vexora.lemonsqueezy.com/checkout/growth",
    NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL: "https://vexora.lemonsqueezy.com/checkout/pro",
    NEXT_PUBLIC_CRYPTO_GROWTH_URL: "https://pay.example/crypto/growth",
    NEXT_PUBLIC_CRYPTO_PRO_URL: "https://pay.example/crypto/pro",
  };

  it("accepts only http(s) checkout URLs", () => {
    expect(safeCheckoutUrl("https://pay.example/x")).toBe("https://pay.example/x");
    expect(safeCheckoutUrl(" http://pay.example/x ")).toBe("http://pay.example/x");
    expect(safeCheckoutUrl("javascript:alert(1)")).toBeNull();
    expect(safeCheckoutUrl("data:text/html,hi")).toBeNull();
    expect(safeCheckoutUrl("/relative")).toBeNull();
    expect(safeCheckoutUrl("")).toBeNull();
    expect(safeCheckoutUrl(undefined)).toBeNull();
  });

  it("falls back to /contact upgrade routes and hides crypto checkout when unconfigured", () => {
    const growth = getCheckoutLinks("growth", noEnv);
    expect(growth).toEqual({
      plan: "growth",
      primaryHref: "/contact?topic=upgrade&plan=growth&method=global",
      primaryExternal: false,
      cryptoHref: null,
      localHref: "/contact?topic=upgrade&plan=growth&method=local",
    });
    const pro = getCheckoutLinks("pro", noEnv);
    expect(pro.primaryHref).toBe("/contact?topic=upgrade&plan=pro&method=global");
    expect(pro.cryptoHref).toBeNull();
    expect(pro.localHref).toBe("/contact?topic=upgrade&plan=pro&method=local");
  });

  it("uses configured global and crypto checkout URLs per plan", () => {
    const growth = getCheckoutLinks("growth", withEnv);
    expect(growth.primaryHref).toBe(withEnv.NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL);
    expect(growth.primaryExternal).toBe(true);
    expect(growth.cryptoHref).toBe(withEnv.NEXT_PUBLIC_CRYPTO_GROWTH_URL);
    expect(growth.localHref).toBe("/contact?topic=upgrade&plan=growth&method=local");

    const pro = getCheckoutLinks("pro", withEnv);
    expect(pro.primaryHref).toBe(withEnv.NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL);
    expect(pro.cryptoHref).toBe(withEnv.NEXT_PUBLIC_CRYPTO_PRO_URL);
    expect(pro.primaryExternal).toBe(true);
  });

  it("prefers Kelviq checkout URLs and falls back to legacy Lemon Squeezy URLs", () => {
    const env = {
      NEXT_PUBLIC_KELVIQ_STANDARD_URL: "https://checkout.kelviq.com/standard",
      NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL: "https://legacy.example/growth",
      NEXT_PUBLIC_KELVIQ_PRO_URL: "javascript:alert(1)",
      NEXT_PUBLIC_LEMONSQUEEZY_PRO_URL: "https://legacy.example/pro",
    };
    const growth = getCheckoutLinks("growth", env);
    expect(growth.primaryHref).toBe("https://checkout.kelviq.com/standard");
    expect(growth.primaryExternal).toBe(true);

    const pro = getCheckoutLinks("pro", env);
    expect(pro.primaryHref).toBe("https://legacy.example/pro");
    expect(pro.primaryExternal).toBe(true);

    const kelviqOnly = getCheckoutLinks("pro", {
      NEXT_PUBLIC_KELVIQ_PRO_URL: "https://checkout.kelviq.com/pro",
    });
    expect(kelviqOnly.primaryHref).toBe("https://checkout.kelviq.com/pro");
    expect(kelviqOnly.primaryExternal).toBe(true);
  });

  it("ignores unsafe or partial checkout URLs and keeps contact fallbacks", () => {
    const links = getCheckoutLinks("growth", {
      NEXT_PUBLIC_LEMONSQUEEZY_GROWTH_URL: "javascript:alert(1)",
      NEXT_PUBLIC_CRYPTO_GROWTH_URL: "not a url",
    });
    expect(links.primaryHref).toBe("/contact?topic=upgrade&plan=growth&method=global");
    expect(links.primaryExternal).toBe(false);
    expect(links.cryptoHref).toBeNull();

    const cryptoOnly = getCheckoutLinks("pro", {
      NEXT_PUBLIC_CRYPTO_PRO_URL: "https://pay.example/crypto/pro",
    });
    expect(cryptoOnly.primaryHref).toBe("/contact?topic=upgrade&plan=pro&method=global");
    expect(cryptoOnly.cryptoHref).toBe("https://pay.example/crypto/pro");
  });

  it("builds contact upgrade hrefs with optional methods", () => {
    expect(contactUpgradeHref("growth")).toBe("/contact?topic=upgrade&plan=growth");
    expect(contactUpgradeHref("pro", "crypto")).toBe(
      "/contact?topic=upgrade&plan=pro&method=crypto"
    );
    expect(contactUpgradeHref("pro", "local")).toBe(
      "/contact?topic=upgrade&plan=pro&method=local"
    );
  });
});
