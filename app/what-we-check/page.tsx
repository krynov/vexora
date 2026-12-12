"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldCheck, Check, Lock, Monitor, Search, Palette, Award, Shield, Clock, Globe, Terminal, AlertCircle, User, Mail, TrendingUp } from "lucide-react";

const WHAT_WE_CHECK_DATA = [
  {
    id: 1,
    title: "Security headers",
    description: "CSP, HSTS, X-Frame-Options, referrer policy and common CORS misconfigurations graded against current best practice.",
    icon: ShieldCheck,
    points: [
      "Content-Security-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "X-Frame-Options",
      "Referrer-Policy"
    ]
  },
  {
    id: 2,
    title: "DNS & TLS verification",
    description: "Real DNS resolution, certificate validity, expiry warnings and redirect chain inspection from the live wire.",
    icon: Monitor,
    points: [
      "Certificate validity",
      "Expiry warnings (30/90/180 days)",
      "Redirect chain analysis",
      "HSTS preload readiness",
      "Mixed content detection"
    ]
  },
  {
    id: 3,
    title: "SEO & metadata",
    description: "Titles, descriptions, canonicals, robots.txt and structured data validated against search engine guidelines.",
    icon: Search,
    points: [
      "Title tag length and quality",
      "Meta description optimization",
      "Canonical tag implementation",
      "Robots.txt directives",
      "Open Graph & Twitter Cards"
    ]
  },
  {
    id: 4,
    title: "Performance & loading",
    description: "Real-world load time measurements, not synthetic lab scores. Every asset and request measured.",
    icon: Palette,
    points: [
      "Time to first byte (TTFB)",
      "Render-blocking CSS/JS",
      "Image compression and format",
      "Response compression (gzip/br)",
      "Critical rendering path"
    ]
  },
  {
    id: 5,
    title: "Accessibility & UX",
    description: "Structural issues that lock real users out and hurt search ranking, graded to WCAG 2.1 standards.",
    icon: Award,
    points: [
      "Language declaration (lang attribute)",
      "Image alt text coverage",
      "Heading order (H1-H6)",
      "Color contrast ratio",
      "Keyboard navigation flow"
    ]
  },
  {
    id: 6,
    title: "Browser compatibility",
    description: "How your site renders across different browsers and devices, identifying legacy fallback issues.",
    icon: Globe,
    points: [
      "Chrome, Firefox, Safari compatibility",
      "Mobile vs desktop rendering differences",
      "Viewport meta tag configuration",
      "Touch target sizing",
      "CSS feature support matrix"
    ]
  },
  {
    id: 7,
    title: "SSL/TLS configuration",
    description: "Complete certificate chain analysis and secure protocol negotiation.",
    icon: Shield,
    points: [
      "Certificate chain completeness",
      "Protocol version (TLS 1.2/1.3)",
      "Cipher suite strength",
      "OCSP stapling status",
      "Private key encryption (2048-bit+)"
    ]
  },
  {
    id: 8,
    title: "Cache & CDN config",
    description: "Browser caching headers, CDN routing and edge cache effectiveness.",
    icon: Clock,
    points: [
      "Cache-Control header presence",
      "ETag configuration",
      "CDN edge node coverage",
      "Cache hit ratio analysis",
      "Maximum-age and s-maxage directives"
    ]
  },
  {
    id: 9,
    title: "Form validation & security",
    description: "HTML5 form attributes and server-side validation checks for data integrity.",
    icon: Terminal,
    points: [
      "Required field validation",
      "Email format validation",
      "CSRF token presence",
      "Input sanitization",
      "Success/error response handling"
    ]
  },
  {
    id: 10,
    title: "Performance metrics",
    description: "Core Web Vitals and additional performance indicators for user experience.",
    icon: TrendingUp,
    points: [
      "Largest Contentful Paint (LCP)",
      "First Input Delay (FID)",
      "Cumulative Layout Shift (CLS)",
      "Speed Index",
      "Total Blocking Time (TBT)"
    ]
  },
  {
    id: 11,
    title: "Cookie & privacy setup",
    description: "Cookie consent, tracking compliance and privacy law adherence (GDPR/CCPA).",
    icon: AlertCircle,
    points: [
      "Cookie consent banner presence",
      "Essential vs tracking cookies",
      "SameSite attribute configuration",
      "Privacy law compliance (GDPR/CCPA)",
      "Data retention policies"
    ]
  },
  {
    id: 12,
    title: "Redirect mapping",
    description: "301/302 redirect chain analysis and link equity preservation.",
    icon: User,
    points: [
      "Redirect chain length",
      "301 vs 302 correctness",
      "Link juice preservation",
      "Orphaned redirect identification",
      "HTTPS vs HTTP redirect consistency"
    ]
  },
  {
    id: 13,
    title: "Image optimization",
    description: "Image formats, dimensions, and lazy loading effectiveness.",
    icon: Mail,
    points: [
      "Modern format usage (WebP/AVIF)",
      "Dimensions vs display size",
      "Lazy loading implementation",
      "Image compression ratio",
      "SVG optimization"
    ]
  },
  {
    id: 14,
    title: "CSP & security policies",
    description: "Deep Content Security Policy analysis and violation reporting.",
    icon: ShieldCheck,
    points: [
      "Directive coverage (default-src, script-src, etc.)",
      "Inline script restriction",
      "Style element limitation",
      "Font script declaration",
      "Sandbox attribute validation"
    ]
  },
  {
    id: 15,
    title: "Real-time scan results",
    description: "Live audit execution, issue prioritization and copy-ready fix generation.",
    icon: Monitor,
    points: [
      "Scan execution speed (target < 15s)",
      "Issue severity classification",
      "Copy-ready patch generation",
      "Re-scan verification capability",
      "Export formats (PDF, JSON, Markdown)"
    ]
  }
];

export default function WhatWeCheckPage() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 px-4 py-12 text-[#E7E9EE] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">What we check</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white">
            One scan. The whole picture.
          </h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-400">
            18 checks, each backed by a real request. Graded, explained, and paired with a fix.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {WHAT_WE_CHECK_DATA.map((item) => (
            <div
              key={item.id}
              className="ux-lift group rounded-2xl border border-white/10 bg-white/[0.02] p-6 hover:border-amber-400/30 hover:bg-white/[0.04] transition-all duration-300 group-hover:scale-105 group-hover:border-amber-500"
              style={{ touchAction: "pan-y pinch-zoom" }}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-400/10 text-amber-400 transition-all duration-200 group-hover:scale-110 group-hover:bg-amber-400/15">
                <item.icon size={20} />
              </div>
              <h3 className="mt-3 text-base font-semibold text-white">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400 line-clamp-2">{item.description}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-400">
                {item.points.map((point) => (
                  <li key={point} className="flex items-start gap-1.5">
                    <Check size={10} className="mt-0.5 shrink-0 text-emerald-400 flex-shrink-0" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}