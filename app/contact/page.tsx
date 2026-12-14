import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Bug, Mail, MessageCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";
import { githubUrl, proWaitlistHref, supportEmail, supportIssueUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "Report a bug, flag a security issue, or ask about Vexora Pro.",
  alternates: { canonical: "/contact" },
};

const CHANNELS = [
  {
    icon: Bug,
    title: "Report a bug",
    body: "Something broken or a check that looks wrong? Open an issue with the URL and what you expected.",
    label: "Open an issue",
    href: supportIssueUrl,
    external: true,
  },
  {
    icon: ShieldAlert,
    title: "Security report",
    body: "Found a vulnerability in Vexora itself? Use a private GitHub advisory so details stay out of public view.",
    label: "Report privately",
    href: `${githubUrl}/security/advisories/new`,
    external: true,
  },
  {
    icon: ShieldCheck,
    title: "Pro access",
    body: "Pro opens at launch. Join the waitlist and tell us what you need unlimited scans for.",
    label: "Join the waitlist",
    href: proWaitlistHref,
    external: true,
  },
];

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />

      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to home
        </Link>

        <span className="mt-8 inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
          <MessageCircle size={13} />
          Contact
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Talk to a human.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-400">
          Pick the channel that fits. No contact form that quietly drops your message.
        </p>

        {supportEmail && (
          <a
            href={`mailto:${supportEmail}`}
            className="group mt-8 flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-amber-400/30 hover:bg-white/[0.05]"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-400/10 text-amber-400">
                <Mail size={18} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">Email us</span>
                <span className="block text-sm text-slate-400">{supportEmail}</span>
              </span>
            </span>
            <ArrowUpRight size={16} className="text-slate-500 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>
        )}

        <div className="mt-6 space-y-4">
          {CHANNELS.map(({ icon: Icon, title, body, label, href, external }) => (
            <a
              key={title}
              href={href}
              {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
              className="group block rounded-xl border border-white/10 bg-white/[0.02] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.04] hover:shadow-xl hover:shadow-black/30"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-slate-300 transition-colors group-hover:bg-amber-400/10 group-hover:text-amber-400">
                  <Icon size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-white">{title}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-400">{body}</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-400">
                    {label}
                    <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                </div>
              </div>
            </a>
          ))}
        </div>

        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          We do not publish an inbox we don&apos;t monitor. If email is not listed above, GitHub is
          the fastest route and keeps the whole thread searchable.
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
