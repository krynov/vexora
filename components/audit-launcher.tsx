"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Globe } from "lucide-react";
import { isSignedIn } from "@/lib/auth/session";

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function AuditLauncher({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const target = normalizeUrl(url);
    if (!target) {
      setError("Enter a website URL to scan.");
      return;
    }
    if (!/^https?:\/\/[^\s.]+\.[^\s]{2,}/i.test(target)) {
      setError("That doesn't look like a valid URL. Try example.com.");
      return;
    }

    setLoading(true);
    const auditPath = `/audit?url=${encodeURIComponent(target)}`;

    if (isSignedIn()) {
      router.push(auditPath);
      return;
    }

    router.push(
      `/sign-up?next=${encodeURIComponent("/audit")}&url=${encodeURIComponent(target)}`
    );
  }

  return (
    <div className={compact ? "w-full" : "w-full max-w-xl"}>
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2 shadow-2xl shadow-black/40 backdrop-blur-xl transition focus-within:border-amber-400/40 focus-within:ring-2 focus-within:ring-amber-400/15 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Globe
            size={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="yourwebsite.com"
            aria-label="Website URL to audit"
            className="w-full rounded-xl bg-transparent py-3 pl-10 pr-3 text-sm text-white placeholder:text-slate-400 outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="ux-press group inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-semibold text-[#0A0E14] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Starting
            </>
          ) : (
            <>
              Run free audit
              <ArrowRight size={16} className="ux-arrow" />
            </>
          )}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-2 pl-1 text-xs text-rose-400">
          {error}
        </p>
      ) : (
        <p className="mt-2 pl-1 text-xs text-slate-400">
          No credit card. Real headers, DNS and TLS checks — results in about 15 seconds.
        </p>
      )}
    </div>
  );
}
