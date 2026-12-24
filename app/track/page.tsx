import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Ticket } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { TrackLookup } from "@/components/track-lookup";

export const metadata: Metadata = {
  title: "Track a ticket",
  description:
    "Follow the status of a Vexora contact message with the VX reference ID from your delivered email.",
  alternates: { canonical: "/track" },
};

export default function TrackPage() {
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
          <Ticket size={13} />
          Ticket tracking
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Track your message.
        </h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-400">
          Enter the reference from your delivered message to see where it is.
          The timeline updates as soon as your ticket moves.
        </p>

        <Suspense
          fallback={
            <div className="mt-8 h-[10.5rem] animate-pulse rounded-2xl border border-white/10 bg-zinc-900/70" />
          }
        >
          <TrackLookup />
        </Suspense>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900/50 px-4 py-3 backdrop-blur-xl">
          <p className="text-xs leading-relaxed text-slate-400">
            Don&apos;t have a reference yet? References are created when a
            message is delivered through the contact form.
          </p>
          <Link
            href="/contact"
            className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08] hover:text-white"
          >
            Contact us
            <ArrowRight size={13} />
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
