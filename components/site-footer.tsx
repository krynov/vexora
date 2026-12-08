import Link from "next/link";
import { Mail, MapPin } from "lucide-react";
import { Logo } from "@/components/logo";
import { BackToTop } from "@/components/back-to-top";
import { FooterAccountLinks } from "@/components/footer-account-links";
import { supportEmail } from "@/lib/site";

const PRODUCT_LINKS = [
  { label: "Features", href: "/features" },
  { label: "Methodology", href: "/methodology" },
  { label: "Sample report", href: "/sample-report" },
  { label: "Pricing", href: "/pricing" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#07090e]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-400">
              Real-time security, SEO and performance audits for teams that ship fast.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              All systems operational
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Product</h3>
            <ul className="mt-4 space-y-2.5">
              {PRODUCT_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Account</h3>
            <FooterAccountLinks />
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Contact</h3>
            <ul className="mt-4 space-y-2.5">
              <li>
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-white"
                >
                  <Mail size={15} />
                  {supportEmail}
                </a>
              </li>
              <li className="inline-flex items-center gap-2 text-sm text-slate-400">
                <MapPin size={15} />
                Lahore, Pakistan
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} Vexora. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <p>Built for the open web.</p>
            <BackToTop />
          </div>
        </div>
      </div>
    </footer>
  );
}
