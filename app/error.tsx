"use client";

import Link from "next/link";
import { ArrowLeft, RotateCcw, TriangleAlert } from "lucide-react";

export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-[#07090e] px-4 py-16 text-center text-slate-100">
      <div className="w-full max-w-md">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/10 text-amber-300">
          <TriangleAlert size={22} />
        </span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          The page hit an unexpected error. Your saved reports are safe — try again, or head back
          home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="ux-press inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300"
          >
            <RotateCcw size={15} />
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft size={15} />
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
