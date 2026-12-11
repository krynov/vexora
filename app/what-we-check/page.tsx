import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, ShieldCheck } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "What we check",
  description:
    "Vexora runs 18 live checks across security headers, DNS & TLS, SEO, performance and accessibility — each graded and paired with a copy-ready fix.",
  alternates: { canonical: "/what-we-check" },
};

const checks = [
  {
    id: "security",
    title: "Security architecture",
    body: "CSP, HSTS, frame and referrer policies graded against current best practice.",
    points: ["Content-Security-Policy", "Strict-Transport-Security", "Frame & MIME protections"],
  },
  {
    id: "dns-tls",
    title: "DNS & TLS verification",
    body: "Real DNS, certificate validity and redirect chains, straight from the wire.",
    points: ["Certificate validity", "Expiry warnings", "Redirect chains"],
  },
  {
    id: "seo-metadata",
    title: "SEO & metadata",
    body: "Titles, descriptions, canonicals, robots.txt and structured data.",
    points: ["Title & meta description", "Canonicals & robots", "Open Graph & structured data"],
  },
  {
    id: "performance",
    title: "Speed & performance",
    body: "Measures what actually affects load time on a real request, not a synthetic lab score.",
    points: ["Time to first byte", "Compression & caching", "Render-blocking assets"],
  },
  {
    id: "accessibility",
    title: "UX & accessibility",
    body: "Catches the structural issues that lock real users out and hurt your search ranking.",
    points: ["Language & viewport", "Image alt coverage", "Heading order & contrast"],
  },
];

export default function WhatWeCheckPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <div className="mt-8 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
            What we check
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            One scan. The whole picture.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-400">
            18 checks, each backed by a real request. Graded, explained, and paired with a fix.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {checks.map(({ id, title, body, points }) => (
            <div
              key={id}
              className="ux-lift group rounded-2xl border border-white/10 bg-white/[0.02] p-6 hover:border-amber-400/30 hover:bg-white/[0.04]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400 transition-all duration-200 group-hover:scale-105 group-hover:bg-amber-400/15">
                <ShieldCheck size={20} />
              </div>
              <h2 className="mt-4 text-base font-semibold text-white">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-400">
                {points.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <Check size={12} className="mt-0.5 shrink-0 text-emerald-400" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
