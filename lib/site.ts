/**
 * Single source of truth for the public site URL.
 * Set NEXT_PUBLIC_SITE_URL in Vercel when a custom domain is attached.
 */
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://vexora-audit.vercel.app"
).replace(/\/+$/, "");

export const siteName = "Vexora";

export const siteDescription =
  "Vexora runs a real-time audit of any website — security headers, DNS, TLS, SEO, performance and accessibility — then hands you the exact fix to ship.";

/**
 * Optional public support inbox. Shown as the copyable badge on /contact and
 * used as the default recipient for contact-form delivery. There is
 * intentionally no invented fallback address: if no mailbox is configured the
 * badge is omitted instead of showing an address nobody reads.
 */
export const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "";

export const contactHref = "/contact";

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
