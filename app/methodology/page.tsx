import { Fingerprint, Activity, Code2 } from "lucide-react";

export default function Methodology() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 py-20 px-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl md:text-5xl font-black mb-6 bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">
          Our Methodology
        </h1>
        <p className="text-slate-400 text-lg mb-12">
          Vexora is built on deterministic scanning principles. No random weightings, no cached results. Just pure, live validation.
        </p>

        <div className="space-y-12">
          <section>
            <div className="flex items-center gap-3 mb-4">
              <Activity className="w-6 h-6 text-cyan-400" />
              <h2 className="text-2xl font-bold">1. Live Asset Fetching</h2>
            </div>
            <p className="text-slate-300 leading-relaxed bg-slate-900/40 p-6 rounded-xl border border-slate-800">
              Unlike traditional tools that rely on stale datasets or third-party APIs, Vexora's engine initiates a live HTTP/2 connection to the target URL at the exact moment of the request. We parse the raw HTML, headers, and payload to ensure the data is accurate down to the millisecond.
            </p>
          </section>

          <section>
            <div className="flex items-center gap-3 mb-4">
              <Fingerprint className="w-6 h-6 text-cyan-400" />
              <h2 className="text-2xl font-bold">2. Deterministic Scoring</h2>
            </div>
            <p className="text-slate-300 leading-relaxed bg-slate-900/40 p-6 rounded-xl border border-slate-800">
              Scoring algorithms shouldn't be a mystery. Vexora uses a strictly deterministic 22-point validation system. A passing check grants a fixed integer value. If you scan the exact same un-updated codebase twice, you will get the exact same score. 
            </p>
          </section>

          <section>
            <div className="flex items-center gap-3 mb-4">
              <Code2 className="w-6 h-6 text-cyan-400" />
              <h2 className="text-2xl font-bold">3. Actionable Remediations</h2>
            </div>
            <p className="text-slate-300 leading-relaxed bg-slate-900/40 p-6 rounded-xl border border-slate-800">
              Spotting an error is only half the battle. Our engine maps failed checks to pre-written, context-aware code patches. Whether it's a missing CSP header in Next.js or an Nginx config tweak, we provide the literal code you need to copy-paste to fix it.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}