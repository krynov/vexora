/**
 * Single source of truth for the public site URL.
 * Set NEXT_PUBLIC_SITE_URL in Vercel when a custom domain is attached.
 */
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://vexora-wine.vercel.app"
).replace(/\/+$/, "");

export const siteName = "Vexora";

export const siteDescription =
  "Vexora runs a real-time audit of any website — security headers, DNS, TLS, SEO, performance and accessibility — then hands you the exact fix to ship.";

/** Public support inbox. Override with NEXT_PUBLIC_SUPPORT_EMAIL once the mailbox exists. */
export const supportEmail =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "hello@vexora.app";

/**
 * Optional Stripe / Lemon Squeezy payment link for the Pro plan.
 * Billing stays hidden behind a waitlist until this is configured.
 */
export const proCheckoutUrl = process.env.NEXT_PUBLIC_PRO_CHECKOUT_URL?.trim() || "";

export const proWaitlistHref = `mailto:${supportEmail}?subject=${encodeURIComponent(
  "Vexora Pro waitlist"
)}&body=${encodeURIComponent(
  "Hi Vexora team,\n\nI'd like access to the Pro plan. My site is:\n\n"
)}`;
