import Link from "next/link";
import { MessageCircle, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { BackToTop } from "@/components/back-to-top";
import { FooterAccountLinks } from "@/components/footer-account-links";
import { contactHref } from "@/lib/site";

const PRODUCT_LINKS = [
  { label: "Features", href: "/features" },
  { label: "Methodology", href: "/methodology" },
  { label: "Sample report", href: "/sample-report" },
  { label: "Pricing", href: "/pricing" },
  { label: "Saved reports", href: "/reports" },
];

const RESOURCE_LINKS = [
  { label: "Security posture", href: "/security" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#07090e]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1.1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
              Live security, SEO and performance audits with fixes you can ship.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Privacy-first by design
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Product</h3>
            <ul className="mt-4 space-y-2.5">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-slate-400 transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Trust & legal
            </h3>
            <ul className="mt-4 space-y-2.5">
              {RESOURCE_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-slate-400 transition-colors hover:text-white"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href={contactHref}
                  className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
                >
                  <MessageCircle size={14} />
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Account</h3>
            <FooterAccountLinks />
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} Vexora. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <ShieldCheck size={13} />
              Read-only audits · no tracking scripts
            </span>
            <BackToTop />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-slate-500 text-xs"
            >
              Docs
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
