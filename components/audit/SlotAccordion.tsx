"use client";

import { useState } from "react";

export interface Slot {
  id: string;
  title: string;
  passed: boolean;
  severity: "critical" | "warning" | "info";
  details: string;
  codeFix?: string;
}

export function SlotAccordion({ slots }: { slots: Slot[] }) {
  const [openSlot, setOpenSlot] = useState<string | null>(null);

  if (!slots || slots.length === 0) {
    return <div className="text-slate-500 text-sm">No checks available for this category.</div>;
  }

  return (
    <div className="space-y-3">
      {slots.map((slot) => {
        const isOpen = openSlot === slot.id;
        return (
          <div
            key={slot.id}
            className="border border-slate-800 bg-slate-900/60 rounded-lg overflow-hidden transition"
          >
            <div
              onClick={() => setOpenSlot(isOpen ? null : slot.id)}
              className="flex items-center justify-between p-4 cursor-pointer hover:bg-slate-800/50"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`w-3 h-3 rounded-full ${
                    slot.passed ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-red-500 shadow-[0_0_8px_#f87171]"
                  }`}
                />
                <span className="font-semibold text-slate-100">{slot.title}</span>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`text-xs px-2 py-1 rounded border uppercase ${
                    slot.passed
                      ? "border-emerald-500/30 text-emerald-400 bg-emerald-950/30"
                      : "border-red-500/30 text-red-400 bg-red-950/30"
                  }`}
                >
                  {slot.passed ? "Passed" : slot.severity}
                </span>
                <span className="text-slate-400 text-sm">{isOpen ? "▲" : "▼"}</span>
              </div>
            </div>

            {isOpen && (
              <div className="p-4 border-t border-slate-800 bg-black/40 text-sm space-y-3">
                <p className="text-slate-300">{slot.details}</p>
                {slot.codeFix && (
                  <div className="mt-2">
                    <p className="text-xs text-cyan-400 font-mono mb-1">Recommended Fix / Header Code:</p>
                    <pre className="p-3 bg-slate-950 border border-slate-800 rounded text-emerald-400 font-mono text-xs overflow-x-auto">
                      {slot.codeFix}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}