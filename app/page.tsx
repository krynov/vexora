import Link from "next/link";
import { Shield, Zap, Search, Lock, ArrowRight, CheckCircle2, BarChart3, Terminal, Cpu, RefreshCw, Layers } from "lucide-react";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      {/* Navbar */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-[#07090e]/80 backdrop-blur-md border-b border-slate-800/80 px-6 py-4">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-8">
            <Link href="/" className="text-xl font-black tracking-tighter text-white flex items-center gap-2">
              <span className="w-3 h-3 bg-cyan-400 rounded-full inline-block shadow-[0_0_12px_rgba(6,182,212,0.8)]"></span>
              Vexora
            </Link>
            <div className="hidden md:flex items-center gap-6 text-sm text-slate-400 font-medium">
              <Link href="/features" className="hover:text-cyan-400 transition">Features</Link>
              <Link href="/methodology" className="hover:text-cyan-400 transition">Methodology</Link>
              <Link href="/pricing" className="hover:text-cyan-400 transition">Pricing</Link>
              <Link href="/sample-report" className="hover:text-cyan-400 transition">Sample Report</Link>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="text-xs font-mono bg-slate-900 border border-slate-800 px-4 py-2 rounded-xl text-cyan-400 hover:border-cyan-500/50 transition">
              Dashboard Access
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-36 pb-20 px-6 max-w-5xl mx-auto text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/60 border border-cyan-800/50 text-cyan-400 text-xs font-mono mb-8">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
          Vexora Security & Performance Engine v2.0
        </div>
        <h1 className="text-5xl md:text-7xl font-black tracking-tight text-white mb-6">
          Instant site audits.<br />
          <span className="bg-gradient-to-r from-cyan-400 to-teal-300 bg-clip-text text-transparent">Zero guesswork.</span>
        </h1>
        <p className="text-slate-400 text-lg md:text-xl max-w-2xl mx-auto mb-10 leading-relaxed">
          A 22-point deep analysis of security, performance, SEO and accessibility — every finding backed by a real fetch, with the exact fix attached.
        </p>

        {/* Audit Input Box */}
        <div className="max-w-xl mx-auto flex flex-col sm:flex-row gap-3 p-2 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-2xl backdrop-blur-sm">
          <input 
            type="text" 
            placeholder="Enter URL (e.g., github.com)" 
            className="flex-1 bg-transparent px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <Link href="/sample-report" className="bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold px-6 py-3 rounded-xl transition shadow-[0_0_20px_rgba(6,182,212,0.3)] text-center flex items-center justify-center">
            Analyze Now
          </Link>
        </div>
        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Shield className="w-3.5 h-3.5 text-cyan-500" /> Secure live HTTP/2 connection test • Instant breakdown
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-20 px-6 max-w-7xl mx-auto border-t border-slate-800/60">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl font-bold text-white mb-3">Built to be checked, not just believed</h2>
          <p className="text-slate-400">Most audit tools ask you to trust a score. Vexora shows its work.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="bg-slate-900/40 border border-slate-800/80 p-8 rounded-3xl hover:border-cyan-500/50 transition">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-800/60 flex items-center justify-center text-cyan-400 mb-6">
              <Zap className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Live, not cached</h3>
            <p className="text-slate-400 text-sm leading-relaxed">Every audit fetches your site fresh, right now — headers, HTML and assets pulled live, not read from a stale snapshot from last week.</p>
          </div>

          <div className="bg-slate-900/40 border border-slate-800/80 p-8 rounded-3xl hover:border-cyan-500/50 transition">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-800/60 flex items-center justify-center text-cyan-400 mb-6">
              <Shield className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Deterministic scoring</h3>
            <p className="text-slate-400 text-sm leading-relaxed">The same page scores the same way twice. No randomized weighting, no score that moves just because you refreshed the page.</p>
          </div>

          <div className="bg-slate-900/40 border border-slate-800/80 p-8 rounded-3xl hover:border-cyan-500/50 transition">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950 border border-cyan-800/60 flex items-center justify-center text-cyan-400 mb-6">
              <BarChart3 className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Transparent limits</h3>
            <p className="text-slate-400 text-sm leading-relaxed">Free plan limits are stated up front — no surprise paywalls hiding inside a report you already paid attention to.</p>
          </div>
        </div>
      </section>

      {/* Deep Engine Inspection Section */}
      <section className="py-20 px-6 max-w-7xl mx-auto border-t border-slate-800/60">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-cyan-400 font-mono text-xs uppercase tracking-wider bg-cyan-950/60 px-3 py-1 rounded-full border border-cyan-800/50">
              Deep Engine Inspection
            </span>
            <h2 className="text-3xl md:text-4xl font-black text-white mt-4 mb-6">
              Advanced diagnostics designed for modern deployment pipelines.
            </h2>
            <p className="text-slate-400 text-sm leading-relaxed mb-6">
              Whether you are shipping high-traffic e-commerce apps or SaaS platforms, Vexora tests critical endpoints, SSL handshakes, and response latencies instantly.
            </p>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-slate-300 text-sm">
                <CheckCircle2 className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                <span>Automated header security checks (CORS, HSTS, X-Frame)</span>
              </div>
              <div className="flex items-center gap-3 text-slate-300 text-sm">
                <CheckCircle2 className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                <span>Asset compression & payload tracking</span>
              </div>
              <div className="flex items-center gap-3 text-slate-300 text-sm">
                <CheckCircle2 className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                <span>Instant action items with exact code snippets</span>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 border border-slate-800 p-8 rounded-3xl relative overflow-hidden">
            <div className="absolute top-0 right-0 bg-cyan-500/10 w-40 h-40 rounded-full blur-3xl pointer-events-none"></div>
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-500 inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-amber-500 inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block"></span>
              </div>
              <span className="text-xs font-mono text-slate-500">vexora-audit-worker.ts</span>
            </div>
            <div className="space-y-3 font-mono text-xs text-slate-300">
              <p className="text-cyan-400">&gt; initiating tcp handshake...</p>
              <p className="text-slate-400">&gt; evaluating http/2 protocol support... [OK]</p>
              <p className="text-slate-400">&gt; scanning security headers... [22 passed, 2 warnings]</p>
              <p className="text-emerald-400">&gt; audit score generated successfully: 9.2 / 10</p>
            </div>
          </div>
        </div>
      </section>

      {/* New Benchmark Comparison Section */}
      <section className="py-20 px-6 max-w-7xl mx-auto border-t border-slate-800/60">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl font-bold text-white mb-3">How Vexora compares</h2>
          <p className="text-slate-400">Engineered specifically for developers who hate bloated audit dashboards.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-slate-900/30 border border-slate-800/80 p-8 rounded-3xl">
            <h3 className="text-lg font-bold text-slate-300 mb-4">Traditional Scanners</h3>
            <ul className="space-y-3 text-sm text-slate-400">
              <li className="flex items-center gap-2">❌ Heavy cached snapshots from hours ago</li>
              <li className="flex items-center gap-2">❌ Vague scores with no direct code fixes</li>
              <li className="flex items-center gap-2">❌ Hidden paywalls locking key diagnostics</li>
            </ul>
          </div>
          <div className="bg-cyan-950/20 border border-cyan-800/50 p-8 rounded-3xl relative">
            <div className="absolute top-4 right-4 bg-cyan-400/10 text-cyan-400 text-xs font-mono px-3 py-1 rounded-full border border-cyan-800/50">
              Vexora Engine
            </div>
            <h3 className="text-lg font-bold text-white mb-4">Vexora Real-Time Protocol</h3>
            <ul className="space-y-3 text-sm text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-cyan-400" /> 100% live HTTP header and asset fetching</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-cyan-400" /> Exact code snippets provided for every warning</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-cyan-400" /> Completely transparent, deterministic scoring</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#040609] py-16 px-6 mt-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
          <div>
            <div className="text-xl font-black text-white flex items-center gap-2 mb-4">
              <span className="w-3 h-3 bg-cyan-400 rounded-full inline-block"></span>
              Vexora
            </div>
            <p className="text-slate-400 text-sm leading-relaxed">
              Programmatic web auditing engine for developers who care about production health.
            </p>
          </div>
          <div>
            <h4 className="text-white font-bold mb-4 text-sm tracking-wider uppercase">Product</h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><Link href="/features" className="hover:text-cyan-400 transition">Features</Link></li>
              <li><Link href="/pricing" className="hover:text-cyan-400 transition">Pricing</Link></li>
              <li><Link href="/sample-report" className="hover:text-cyan-400 transition">Sample Report</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-bold mb-4 text-sm tracking-wider uppercase">Methodology</h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><Link href="/methodology" className="hover:text-cyan-400 transition">Security Checks</Link></li>
              <li><Link href="/methodology" className="hover:text-cyan-400 transition">Performance Specs</Link></li>
              <li><Link href="/methodology" className="hover:text-cyan-400 transition">Scoring Rules</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-bold mb-4 text-sm tracking-wider uppercase">Developer</h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li><a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-cyan-400 transition">GitHub Repo</a></li>
              <li><span className="text-slate-500">API Documentation</span></li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto pt-8 border-t border-slate-900 flex flex-col md:flex-row justify-between items-center text-xs text-slate-500">
          <p>© 2026 Vexora Engine. All rights reserved.</p>
          <p className="mt-4 md:mt-0 font-mono">Crafted with precision for production apps.</p>
        </div>
      </footer>
    </main>
  );
}