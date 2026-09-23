import Link from "next/link";
import { CheckCircle2, AlertTriangle, ShieldCheck, Zap } from "lucide-react";

export default function SampleReport() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 py-20 px-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-12 border-b border-slate-800 pb-6 gap-4">
          <div>
            <span className="text-cyan-400 font-mono text-xs uppercase tracking-wider bg-cyan-950/60 px-3 py-1 rounded-full border border-cyan-800/50">
              Sample Audit Report
            </span>
            <h1 className="text-3xl font-black mt-2">example-store.com</h1>
            <p className="text-slate-400 text-sm mt-1">Scanned on live HTTP/2 connection • 22 checks evaluated</p>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 px-6 py-4 rounded-2xl text-center">
            <span className="text-xs text-slate-400 block uppercase tracking-wider">Overall Score</span>
            <span className="text-3xl font-black text-emerald-400">9.2<span className="text-slate-500 text-lg">/10</span></span>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
            <div className="flex items-center gap-3 mb-3 text-cyan-400">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="font-bold text-slate-200">Security Headers</h3>
            </div>
            <p className="text-2xl font-black text-white mb-1">100%</p>
            <p className="text-xs text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> CORS, CSP, HSTS Configured
            </p>
          </div>

          <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
            <div className="flex items-center gap-3 mb-3 text-cyan-400">
              <Zap className="w-5 h-5" />
              <h3 className="font-bold text-slate-200">Performance</h3>
            </div>
            <p className="text-2xl font-black text-white mb-1">84%</p>
            <p className="text-xs text-amber-400 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> 2 uncompressed images found
            </p>
          </div>

          <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
            <div className="flex items-center gap-3 mb-3 text-cyan-400">
              <CheckCircle2 className="w-5 h-5" />
              <h3 className="font-bold text-slate-200">SEO & Meta</h3>
            </div>
            <p className="text-2xl font-black text-white mb-1">95%</p>
            <p className="text-xs text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> OpenGraph tags active
            </p>
          </div>
        </div>

        {/* Action Button */}
        <div className="text-center bg-gradient-to-r from-cyan-950/40 to-slate-900/40 border border-cyan-800/40 p-8 rounded-3xl">
          <h3 className="text-xl font-bold mb-2">Want to see your own website's breakdown?</h3>
          <p className="text-slate-400 text-sm mb-6 max-w-lg mx-auto">
            Run a live, deep programmatic check on your web application in seconds.
          </p>
          <Link href="/" className="inline-block bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-8 py-3 rounded-xl transition shadow-[0_0_20px_rgba(6,182,212,0.25)]">
            Run Live Audit Now
          </Link>
        </div>
      </div>
    </main>
  );
}