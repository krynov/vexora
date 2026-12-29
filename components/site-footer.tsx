import Link from "next/link";
import { GitBranch, ShieldCheck } from "lucide-react";
import { BackToTop } from "@/components/back-to-top";
import { TrackingLookup } from "@/components/tracking-lookup";
import { contactHref } from "@/lib/site";

const LEGAL_LINKS = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Contact", href: contactHref },
];

/**
 * Deliberately minimal footer: brand blurb, the Tracking / Reference ID
 * lookup, legal links and back-to-top. Navigation lives in the header.
 */
export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-white/10 bg-[#07090e]">
      {/* Ambient glow + hairline gradient along the top edge. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-40 w-[48rem] -translate-x-1/2 rounded-full bg-amber-400/[0.06] blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid items-start gap-8 md:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="max-w-sm text-sm leading-relaxed text-slate-400">
              Live security, SEO and performance audits with fixes you can actually ship.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-1 text-xs font-medium text-emerald-300">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.18)]"
              />
              Privacy-first by design
            </p>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck size={12} />
              Read-only scans · no tracking scripts
            </p>
          </div>

          <div className="md:justify-self-end">
            <TrackingLookup />
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-5 sm:flex-row">
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} Vexora. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
            {LEGAL_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="transition-colors hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="https://github.com/krynov/vexora"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-white"
            >
              <GitBranch size={13} aria-hidden="true" />
              Source
            </Link>
            <BackToTop />
          </div>
        </div>
      </div>
    </footer>
  );
}
