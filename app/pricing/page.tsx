import Link from "next/link";
import { Check } from "lucide-react";

export default function Pricing() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 py-20 px-6 relative overflow-hidden">
      <div className="max-w-5xl mx-auto relative z-10">
        <div className="text-center mb-16">
          <h1 className="text-4xl md:text-5xl font-black mb-4 bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">
            Transparent Pricing
          </h1>
          <p className="text-slate-400 max-w-xl mx-auto">
            Zero hidden fees. Start for free, upgrade when you need automated CLI patches and PDF exports.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          {/* Free Tier */}
          <div className="bg-slate-900/30 border border-slate-800 p-8 rounded-3xl">
            <h3 className="text-2xl font-bold text-slate-200">Community</h3>
            <div className="mt-4 mb-6">
              <span className="text-4xl font-black text-white">$0</span>
              <span className="text-slate-400 text-sm">/ forever</span>
            </div>
            <ul className="space-y-4 mb-8 text-sm text-slate-300">
              {["22-point standard audits", "Live site fetching", "Security & SEO checks", "Basic manual fixes"].map((item, i) => (
                <li key={i} className="flex items-center gap-3">
                  <Check className="w-4 h-4 text-emerald-400" /> {item}
                </li>
              ))}
            </ul>
            <Link href="/" className="block text-center w-full bg-slate-800 hover:bg-slate-700 text-cyan-400 font-bold py-3 rounded-xl border border-slate-700 transition">
              Run Free Scan
            </Link>
          </div>

          {/* Pro Tier */}
          <div className="bg-gradient-to-b from-cyan-950/40 to-[#07090e] border border-cyan-800/60 p-8 rounded-3xl relative shadow-[0_0_30px_rgba(6,182,212,0.1)]">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-cyan-500 text-slate-950 text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-widest">
              Most Popular
            </div>
            <h3 className="text-2xl font-bold text-cyan-400">Pro Developer</h3>
            <div className="mt-4 mb-6">
              <span className="text-4xl font-black text-white">$15</span>
              <span className="text-slate-400 text-sm">/ month</span>
            </div>
            <ul className="space-y-4 mb-8 text-sm text-slate-300">
              {["Everything in Community", "Auto-generated CLI Bash scripts", "White-label PDF exports", "API Access for CI/CD pipelines", "Priority Node fetching"].map((item, i) => (
                <li key={i} className="flex items-center gap-3">
                  <Check className="w-4 h-4 text-cyan-400" /> {item}
                </li>
              ))}
            </ul>
            <button className="block w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 rounded-xl transition">
              Upgrade to Pro
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}