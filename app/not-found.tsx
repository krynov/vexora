import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";
import { SiteNav } from "@/components/site-nav";
import { SiteFooter } from "@/components/site-footer";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100">
      <SiteNav />
      <main id="main-content" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-[26rem] w-[40rem] -translate-x-1/2 rounded-full bg-amber-400/[0.07] blur-[110px]"
        />
        <div className="relative mx-auto flex max-w-3xl flex-col items-center px-4 py-28 text-center sm:px-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-slate-400">
            <SearchX size={14} />
            404 — page not found
          </span>
          <h1 className="mt-6 text-balance text-4xl font-black tracking-tight text-white sm:text-5xl">
            This page took a wrong turn.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-400">
            The link you followed doesn&apos;t exist, or the page moved. Head back home or run a
            fresh audit while you&apos;re here.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300"
            >
              <ArrowLeft size={16} />
              Back to home
            </Link>
            <Link
              href="/#audit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.07]"
            >
              Run a free audit
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
