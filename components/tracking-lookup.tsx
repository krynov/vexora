"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { resolveLookupInput } from "@/lib/report/lookup";

/**
 * Compact footer lookup for shared-report tracking IDs (`vx_...`) and contact
 * ticket references (`VX-XXXXXX`). Tracking IDs jump to the shared scorecard
 * lookup, which verifies the HMAC suffix and resolves the stored payload.
 */
export function TrackingLookup() {
  const router = useRouter();
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resolution = resolveLookupInput(value);
    if (!resolution.ok) {
      setError(resolution.error);
      return;
    }
    setError("");
    router.push(resolution.href);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="w-full max-w-sm">
      <label
        htmlFor={inputId}
        className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500"
      >
        Tracking / Reference ID
      </label>
      <div className="mt-2 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            id={inputId}
            name="reference"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError("");
            }}
            placeholder="vx_... or VX-XXXXXX"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="w-full min-w-0 rounded-lg border border-white/10 bg-black/30 py-2 pl-8 pr-3 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
          />
        </div>
        <button
          type="submit"
          className="ux-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/[0.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
        >
          Look up
        </button>
      </div>
      <p
        id={errorId}
        role={error ? "alert" : undefined}
        aria-live="polite"
        className={`mt-2 min-h-[1rem] text-[11px] leading-relaxed ${
          error ? "text-rose-300" : "text-slate-500"
        }`}
      >
        {error || "Open a shared scorecard by tracking ID, or track a contact ticket."}
      </p>
    </form>
  );
}
