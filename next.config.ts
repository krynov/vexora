import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Firebase Auth needs its own origins for the popup/iframe flow, and Next.js
// injects inline bootstrap scripts. Everything else stays on this origin.
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Local dev runs on http://localhost; only force HTTPS in production.
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
  // challenges.cloudflare.com serves the Turnstile browser check used before
  // running audits. It stays out of the bundle until someone opens /audit.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://apis.google.com https://www.gstatic.com https://www.google.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://www.gstatic.com https://*.googleusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.cloudfunctions.net https://challenges.cloudflare.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Isolate the browsing context while still allowing the Firebase popup flow:
  // `same-origin-allow-popups` keeps opened windows script-accessible to their
  // opener, unlike `same-origin`/`noopener-allow-popups`.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // Stop browsers from MIME-sniffing responses away from the declared type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Don't leak full URLs to third parties.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app is never meant to be framed by another origin. CSP also sets
  // frame-ancestors 'none'; X-Frame-Options is the legacy belt-and-braces.
  { key: "X-Frame-Options", value: "DENY" },
  // Disable powerful browser features we don't use.
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=(), browsing-topics=()",
  },
  // Only this origin may load our subresources.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // Legacy Flash/PDF policy — no cross-domain policy files are served.
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Force HTTPS for two years (Vercel terminates TLS for all deployments).
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // firebase-admin pulls in native/gRPC-ish deps; keep it out of the bundle.
  serverExternalPackages: ["firebase-admin"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
