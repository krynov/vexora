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

export const supportEmail = "fahadkhanhereok@gmail.com";
