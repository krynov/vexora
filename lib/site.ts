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

/**
 * Optional public support inbox. There is intentionally no invented fallback
 * address: if no mailbox is configured the site routes people to /contact
 * instead of showing an email nobody reads.
 */
export const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "";

export const contactHref = "/contact";

export const supportHref = supportEmail ? `mailto:${supportEmail}` : contactHref;

export const githubUrl = "https://github.com/krynov/vexora";

export const supportIssueUrl = `${githubUrl}/issues/new`;

export const supportIssueChooserUrl = `${supportIssueUrl}/choose`;

/**
 * Pro stays a waitlist until a real checkout is configured. The waitlist is a
 * prefilled GitHub issue rather than a fake email address.
 */
export const proWaitlistHref = `${supportIssueUrl}?title=${encodeURIComponent(
  "Vexora Pro waitlist"
)}&body=${encodeURIComponent(
  "Hi Vexora team,\n\nI'd like access to the Pro plan when it opens. My site is:\n\n"
)}`;

/**
 * Optional Stripe / Lemon Squeezy payment link for the Pro plan.
 * Billing stays hidden behind a waitlist until this is configured.
 */
export const proCheckoutUrl = process.env.NEXT_PUBLIC_PRO_CHECKOUT_URL?.trim() || "";
