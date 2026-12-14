/**
 * Framework-aware, copy-paste fixes for failed audit checks.
 *
 * Kept separate from the engine so the result payload stays lean: the report UI
 * derives snippets from the check that failed, the target origin and the check
 * label. Every snippet is a complete, ready-to-paste block rather than a hint.
 */

export interface FixSnippet {
  label: string;
  code: string;
}

function metaSnippet(line: string): FixSnippet[] {
  return [
    {
      label: "Next.js (app/layout.tsx metadata)",
      code: `export const metadata = {\n  // add the matching field below\n};\n\n// Or add it directly in the <head> of your page:\n${line}`,
    },
    { label: "Plain HTML", code: line },
  ];
}

function headerSnippets(header: string, value: string): FixSnippet[] {
  return [
    {
      label: "next.config.ts",
      code: `const securityHeaders = [\n  { key: "${header}", value: "${value}" },\n];\n\nexport default {\n  async headers() {\n    return [{ source: "/(.*)", headers: securityHeaders }];\n  },\n};`,
    },
    {
      label: "vercel.json",
      code: `{\n  "headers": [\n    {\n      "source": "/(.*)",\n      "headers": [\n        { "key": "${header}", "value": "${value}" }\n      ]\n    }\n  ]\n}`,
    },
    {
      label: "Nginx",
      code: `add_header ${header} "${value}" always;`,
    },
  ];
}

function securityHeaders(origin: string, url: string): FixSnippet[] {
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "example.com";
    }
  })();
  return [
    {
      label: "next.config.ts — all core headers",
      code: `const securityHeaders = [\n  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },\n  { key: "X-Content-Type-Options", value: "nosniff" },\n  { key: "X-Frame-Options", value: "DENY" },\n  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },\n  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },\n  { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" },\n];\n\nexport default {\n  async headers() {\n    return [{ source: "/(.*)", headers: securityHeaders }];\n  },\n};`,
    },
    {
      label: "Nginx",
      code: `server {\n  add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;\n  add_header X-Content-Type-Options "nosniff" always;\n  add_header X-Frame-Options "DENY" always;\n  add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" always;\n}`,
    },
    {
      label: "Cloudflare (Transform Rules → Modify response header)",
      code: `Set static header:\nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'\n\nAlso enable "Always Use HTTPS" and HSTS in SSL/TLS → Edge Certificates.\nCanonical origin: ${origin} (${host})`,
    },
  ];
}

export function fixSnippetsFor(categoryId: string, label: string, url: string): FixSnippet[] {
  const origin = (() => {
    try {
      return new URL(url).origin;
    } catch {
      return "https://example.com";
    }
  })();

  const key = `${categoryId}|${label}`;

  switch (key) {
    case "seo|Title tag":
      return [
        {
          label: "Next.js metadata",
          code: `export const metadata = {\n  title: "Primary keyword — brand name",\n};`,
        },
        { label: "Plain HTML", code: `<title>Primary keyword — brand name</title>` },
      ];
    case "seo|Meta description":
      return metaSnippet(
        `<meta name="description" content="One clear 50–160 character sentence describing this page.">`
      );
    case "seo|Canonical tag":
      return [
        {
          label: "Next.js metadata",
          code: `export const metadata = {\n  alternates: { canonical: "${origin}/" },\n};`,
        },
        {
          label: "Plain HTML",
          code: `<link rel="canonical" href="${origin}/">`,
        },
      ];
    case "seo|H1 heading":
      return [
        {
          label: "Plain HTML",
          code: `<h1>One clear page heading</h1>\n<!-- exactly one <h1> per page -->`,
        },
      ];
    case "seo|robots.txt":
      return [
        {
          label: "app/robots.ts",
          code: `import type { MetadataRoute } from "next";\n\nexport default function robots(): MetadataRoute.Robots {\n  return {\n    rules: { userAgent: "*", allow: "/" },\n    sitemap: "${origin}/sitemap.xml",\n  };\n}`,
        },
        { label: "public/robots.txt", code: `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml` },
      ];
    case "seo|sitemap.xml":
      return [
        {
          label: "app/sitemap.ts",
          code: `import type { MetadataRoute } from "next";\n\nexport default function sitemap(): MetadataRoute.Sitemap {\n  return [\n    { url: "${origin}/", lastModified: new Date(), changeFrequency: "weekly", priority: 1 },\n  ];\n}`,
        },
        {
          label: "public/sitemap.xml",
          code: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n</urlset>`,
        },
      ];
    case "seo|Structured data (JSON-LD)":
      return [
        {
          label: "Plain HTML (JSON-LD)",
          code: `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "WebSite",\n  "name": "Your site",\n  "url": "${origin}/"\n}\n</script>`,
        },
      ];
    case "social-metadata|og:title":
    case "social-metadata|og:description":
    case "social-metadata|og:image":
    case "social-metadata|og:url":
    case "social-metadata|twitter:card": {
      const property = label;
      return [
        {
          label: "Next.js metadata",
          code: `export const metadata = {\n  openGraph: {\n    title: "Your page title",\n    description: "Your page description",\n    url: "${origin}/",\n    images: [{ url: "${origin}/opengraph-image" }],\n  },\n  twitter: { card: "summary_large_image" },\n};`,
        },
        {
          label: "Plain HTML",
          code:
            property === "twitter:card"
              ? `<meta name="twitter:card" content="summary_large_image">`
              : `<meta property="${property}" content="${
                  property === "og:url" ? `${origin}/` : property === "og:image" ? `${origin}/og.png` : "Your value"
                }">`,
        },
      ];
    }
    case "mobile|Viewport meta tag":
      return [
        {
          label: "Next.js viewport export",
          code: `import type { Viewport } from "next";\n\nexport const viewport: Viewport = {\n  width: "device-width",\n  initialScale: 1,\n};`,
        },
        {
          label: "Plain HTML",
          code: `<meta name="viewport" content="width=device-width, initial-scale=1">`,
        },
      ];
    case "mobile|Apple touch icon":
      return [
        {
          label: "app/apple-icon.tsx (Next.js generates the link)",
          code: `import { ImageResponse } from "next/og";\n\nexport const size = { width: 180, height: 180 };\n\nexport default function AppleIcon() {\n  return new ImageResponse(\n    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0A0E14", color: "#F0B429", fontSize: 96 }}>V</div>\n  );\n}`,
        },
        { label: "Plain HTML", code: `<link rel="apple-touch-icon" href="/apple-touch-icon.png">` },
      ];
    case "mobile|Web app manifest":
    case "trust-signals|Web app manifest":
      return [
        {
          label: "app/manifest.ts",
          code: `import type { MetadataRoute } from "next";\n\nexport default function manifest(): MetadataRoute.Manifest {\n  return {\n    name: "Your site",\n    short_name: "Site",\n    start_url: "/",\n    display: "standalone",\n    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],\n  };\n}`,
        },
        { label: "Plain HTML", code: `<link rel="manifest" href="/manifest.webmanifest">` },
      ];
    case "trust-signals|Favicon":
      return [{ label: "Plain HTML", code: `<link rel="icon" href="/favicon.ico" sizes="any">` }];
    case "accessibility|Images with alt text":
    case "image-optimization|Width/height attributes":
    case "image-optimization|Lazy loading":
      return [
        {
          label: "HTML",
          code: `<img src="/image.webp" alt="Describe the image" width="800" height="450" loading="lazy" decoding="async">`,
        },
        {
          label: "Next.js",
          code: `import Image from "next/image";\n\n<Image src="/image.webp" alt="Describe the image" width={800} height={450} />`,
        },
      ];
    case "html-structure|lang attribute":
    case "accessibility|Document language":
      return [
        {
          label: "Next.js app/layout.tsx",
          code: `export default function RootLayout({ children }: { children: React.ReactNode }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}`,
        },
        { label: "Plain HTML", code: `<html lang="en">` },
      ];
    case "performance|Compression":
      return [
        {
          label: "next.config.ts",
          code: `const nextConfig = {\n  compress: true,\n};\n\nexport default nextConfig;`,
        },
        {
          label: "Nginx",
          code: `gzip on;\ngzip_types text/html text/css application/javascript application/json image/svg+xml;\n# Brotli is better if your build includes the module:\n# brotli on;`,
        },
      ];
    case "performance|Referenced scripts & stylesheets":
      return [
        {
          label: "Next.js — defer non-critical scripts",
          code: `import Script from "next/script";\n\n<Script src="https://example.com/analytics.js" strategy="lazyOnload" />`,
        },
      ];
    case "security-headers|Strict-Transport-Security (HSTS)":
      return headerSnippets(
        "Strict-Transport-Security",
        "max-age=63072000; includeSubDomains; preload"
      );
    case "security-headers|Content-Security-Policy":
      return headerSnippets(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"
      );
    case "security-headers|X-Frame-Options":
      return headerSnippets("X-Frame-Options", "DENY");
    case "security-headers|X-Content-Type-Options":
      return headerSnippets("X-Content-Type-Options", "nosniff");
    case "security-headers|Referrer-Policy":
      return headerSnippets("Referrer-Policy", "strict-origin-when-cross-origin");
    case "security-headers|Permissions-Policy":
      return headerSnippets("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    case "email-auth|SPF record": {
      const host = (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return "example.com";
        }
      })();
      return [
        {
          label: "DNS TXT record",
          code: `Name:  ${host}\nType:  TXT\nValue: v=spf1 include:_spf.google.com ~all`,
        },
      ];
    }
    case "email-auth|DMARC record": {
      const host = (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return "example.com";
        }
      })();
      return [
        {
          label: "DNS TXT record",
          code: `Name:  _dmarc.${host}\nType:  TXT\nValue: v=DMARC1; p=none; rua=mailto:dmarc@${host}`,
        },
      ];
    }
    case "dns-security|CAA record": {
      const host = (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return "example.com";
        }
      })();
      return [
        {
          label: "DNS CAA record",
          code: `Name:  ${host}\nType:  CAA\nValue: 0 issue "letsencrypt.org"\nValue: 0 issue "pki.goog"`,
        },
      ];
    }
    case "server-hardening|Server version disclosure":
      return [
        { label: "Nginx", code: `server_tokens off;` },
        { label: "Apache", code: `ServerTokens Prod\nServerSignature Off` },
      ];
    case "server-hardening|Risky HTTP methods exposed":
      return [
        {
          label: "Nginx — block risky methods",
          code: `if ($request_method !~ ^(GET|HEAD|POST|OPTIONS)$) {\n  return 405;\n}`,
        },
      ];
    case "structured-data|JSON-LD present":
      return [
        {
          label: "Plain HTML (JSON-LD)",
          code: `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@graph": [\n    { "@type": "Organization", "name": "Your site", "url": "${origin}/", "logo": "${origin}/icon.svg" },\n    { "@type": "WebSite", "name": "Your site", "url": "${origin}/" }\n  ]\n}\n</script>`,
        },
      ];
    case "structured-data|Organization schema":
      return [
        {
          label: "Organization JSON-LD",
          code: `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Organization",\n  "name": "Your site",\n  "url": "${origin}/",\n  "logo": "${origin}/icon.svg",\n  "sameAs": ["https://github.com/your-org"]\n}\n</script>`,
        },
      ];
    case "trust-signals|security.txt":
      return [
        {
          label: "public/.well-known/security.txt",
          code: `Contact: mailto:security@example.com\nExpires: 2027-12-31T23:59:00.000Z\nPreferred-Languages: en\nCanonical: ${origin}/.well-known/security.txt`,
        },
      ];
    case "monetization|ads.txt":
      return [
        {
          label: "public/ads.txt",
          code: `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0`,
        },
      ];
    default:
      break;
  }

  if (categoryId === "security-headers") return securityHeaders(origin, url);
  return [];
}
