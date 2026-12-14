import Link from "next/link";
import {
  ShieldCheck,
  Radar,
  BookOpen,
  FileText,
  CreditCard,
  Bookmark,
  Lock,
  ScrollText,
  Mail,
  LayoutDashboard,
  ScanLine,
  ArrowUpRight,
  GitBranch,
  Cookie,
  Info,
  Code2,
} from "lucide-react";
import { LogoMark } from "@/components/logo";
import { BackToTop } from "@/components/back-to-top";
import { contactHref } from "@/lib/site";

type FooterLink = {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number | string; className?: string }>;
  external?: boolean;
};

const PRODUCT_LINKS: FooterLink[] = [
  { label: "Features", href: "/features", icon: Radar },
  { label: "Methodology", href: "/methodology", icon: BookOpen },
  { label: "Sample report", href: "/sample-report", icon: FileText },
  { label: "Pricing", href: "/pricing", icon: CreditCard },
  { label: "Saved reports", href: "/reports", icon: Bookmark },
];

const RESOURCE_LINKS: FooterLink[] = [
  { label: "Developers / API", href: "/developers", icon: Code2 },
  { label: "Security posture", href: "/security", icon: ShieldCheck },
  { label: "Privacy", href: "/privacy", icon: Lock },
  { label: "Cookie policy", href: "/cookies", icon: Cookie },
  { label: "Terms", href: "/terms", icon: ScrollText },
  { label: "Contact", href: contactHref, icon: Mail },
];

const QUICK_LINKS: FooterLink[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "New audit", href: "/#audit", icon: ScanLine },
  { label: "About", href: "/about", icon: Info },
  { label: "My reports", href: "/reports", icon: Bookmark },
];

function FooterColumn({ heading, links }: { heading: string; links: FooterLink[] }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
        {heading}
      </h3>
      <ul className="mt-4 space-y-1">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <li key={link.href + link.label}>
              <Link
                href={link.href}
                className="ux-link-row group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-400 hover:bg-white/[0.04] hover:text-white"
              >
                <Icon size={14} className="ux-link-icon shrink-0 text-slate-500" />
                <span>{link.label}</span>
                <ArrowUpRight
                  size={12}
                  className="ml-auto -translate-x-1 text-slate-600 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:text-amber-400 group-hover:opacity-100"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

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

      <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="inline-flex items-center gap-3">
              <LogoMark className="h-10 w-10" />
              <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
              Live security, SEO and performance audits with fixes you can actually ship.
            </p>

            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              Privacy-first by design
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck size={12} />
              Read-only scans · no tracking scripts
            </p>
          </div>

          <FooterColumn heading="Product" links={PRODUCT_LINKS} />
          <FooterColumn heading="Trust & legal" links={RESOURCE_LINKS} />
          <FooterColumn heading="Company" links={QUICK_LINKS} />
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-5 border-t border-white/10 pt-6 sm:flex-row">
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} Vexora. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
            <Link
              href="/security"
              className="ux-link-row inline-flex items-center gap-1.5 hover:text-white"
            >
              <ShieldCheck size={13} className="ux-link-icon text-emerald-400" />
              Security posture
            </Link>
            <Link
              href="https://github.com/krynov/vexora"
              className="ux-link-row inline-flex items-center gap-1.5 hover:text-white"
            >
              <GitBranch size={13} className="ux-link-icon" />
              Source
            </Link>
            <BackToTop />
          </div>
        </div>
      </div>
    </footer>
  );
}