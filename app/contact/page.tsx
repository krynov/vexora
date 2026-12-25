import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Mail, MessageCircle, ShieldAlert } from "lucide-react";
import { ContactForm } from "@/components/contact-form";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import {
  initialContactTopic,
  parseContactUpgradeQuery,
} from "@/lib/contact/upgrade";
import { githubUrl, supportEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "Send a bug report, security note, or plan upgrade request straight to the Vexora inbox.",
  alternates: { canonical: "/contact" },
};

type ContactSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function ContactPage({
  searchParams,
}: {
  searchParams: ContactSearchParams;
}) {
  const params = await searchParams;
  const upgrade = parseContactUpgradeQuery(params);
  const initialTopic = initialContactTopic(params);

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
        <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-400">
          Send a message straight to our inbox. We read every one and reply by email.
        </p>

        <ContactForm
          supportEmail={supportEmail}
          initialTopic={initialTopic}
          upgrade={
            upgrade
              ? {
                  plan: upgrade.plan,
                  planName: upgrade.planName,
                  priceLabel: upgrade.priceLabel,
                  methodLabel: upgrade.methodLabel,
                  defaultMessage: upgrade.defaultMessage,
                }
              : null
          }
        />

        <div className="mt-8 flex items-start gap-2.5 rounded-xl border border-white/10 bg-zinc-900/50 px-4 py-3 backdrop-blur-xl">
          <ShieldAlert size={15} className="mt-0.5 shrink-0 text-slate-500" />
          <p className="text-xs leading-relaxed text-slate-400">
            Found a critical vulnerability in Vexora itself? Please report it privately through{" "}
            <a
              href={`${githubUrl}/security/advisories/new`}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 font-medium text-amber-300 hover:text-amber-200"
            >
              GitHub security advisories
              <ArrowUpRight size={12} />
            </a>{" "}
            instead of including exploit details here.
          </p>
        </div>

        {supportEmail && (
          <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Mail size={12} />
            Prefer email? Send to the inbox shown above — messages from this form land there
            directly.
          </p>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
