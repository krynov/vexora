"use client";

import Link from "next/link";
import { useState } from "react";
import { Shield, Zap, Search, Lock, ArrowRight, CheckCircle2, BarChart3, Terminal, Cpu, RefreshCw, Layers, Menu, X, ArrowLeft, Mail, Phone, MapPin } from "lucide-react";

export default function Home() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 selection:bg-cyan-500 selection:text-slate-950">
      {/* Navbar with Mobile Hamburger */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-[#07090e]/90 backdrop-blur-md border-b border-slate-800/80 px-6 py-4">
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
          
          <div className="hidden md:flex items-center gap-4">
            <Link href="/login" className="text-xs font-mono bg-slate-900 border border-slate-800 px-4 py-2 rounded-xl text-cyan-400 hover:border-cyan-500/50 transition">
              Dashboard Access
            </Link>
          </div>

          {/* Mobile Hamburger Button */}
          <button 
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)} 
            className="md:hidden text-slate-300 hover:text-cyan-400 focus:outline-none p-1"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden absolute top-full left-0 right-0 bg-[#07090e] border-b border-slate-800 px-6 py-6 space-y-4 shadow-2xl animate-in slide-in-from-top-2">
            <Link 
              href="/features" 
              onClick={() => setMobileMenuOpen(false)}
              className="block text-base text-slate-300 hover:text-cyan-400 transition"
            >
              Features
            </Link>
            <Link 
              href="/methodology" 
              onClick={() => setMobileMenuOpen(false)}
              className="block text-base text-slate-300 hover:text-cyan-400 transition"
            >
              Methodology
            </Link>
            <Link 
              href="/pricing" 
              onClick={() => setMobileMenuOpen(false)}
              className="block text-base text-slate-300 hover:text-cyan-400 transition"
            >
              Pricing
            </Link>
            <Link 
              href="/sample-report" 
              onClick={() => setMobileMenuOpen(false)}
              className="block text-base text-slate-300 hover:text-cyan-400 transition"
            >
              Sample Report
            </Link>
            <div className="pt-4 border-t border-slate-800">
              <Link 
                href="/login" 
                onClick={() => setMobileMenuOpen(false)}
                className="block text-center text-xs font-mono bg-slate-900 border border-slate-800 px-4 py-3 rounded-xl text-cyan-400"
              >
                Dashboard Access
              </Link>
            </div>
          </div>
        )}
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

      {/* Original Heavy Live Audit Program & Graphs Section */}
      <section className="py-16 px-6 max-w-7xl mx-auto border-t border-slate-800/60">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-4">
          <div>
            <span className="text-cyan-400 font-mono text-xs uppercase tracking-wider bg-cyan-950/60 px-3 py-1 rounded-full border border-cyan-800/50">
              Live Telemetry & Metrics
            </span>
            <h2 className="text-2xl md:text-3xl font-black text-white mt-2">Real-Time Performance Matrix</h2>
          </div>
          <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 px-4 py-2 rounded-xl text-xs font-mono text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
            Engine Status: Operational (Latency: 24ms)
          </div>
        </div>

        {/* Advanced Metrics Grid with Graphs UI */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* Security Header Score Card */}
          <div className="bg-slate-900/50 border border-slate-800 p-6 rounded-3xl relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-mono text-slate-400">SECURITY PROTOCOL</span>
                <Shield className="w-5 h-5 text-cyan-400" />
              </div>
              <div className="text-3xl font-black text-white mb-1">98.4%</div>
              <p className="text-xs text-slate-400 mb-6">SSL Handshake, HSTS & CSP Compliance</p>
            </div>
            {/* Visual Bar Graph Simulation */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono text-slate-500">
                <span>Cipher Strength</span>
                <span className="text-cyan-400">256-bit</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-cyan-500 to-teal-400 h-full w-[98%]"></div>
              </div>
            </div>
          </div>

          {/* Performance Payload Card */}
          <div className="bg-slate-900/50 border border-slate-800 p-6 rounded-3xl relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-mono text-slate-400">PAYLOAD & ASSETS</span>
                <Zap className="w-5 h-5 text-amber-400" />
              </div>
              <div className="text-3xl font-black text-white mb-1">1.24 MB</div>
              <p className="text-xs text-slate-400 mb-6">DOM Tree & Uncompressed Scripts</p>
            </div>
            {/* Visual Bar Graph Simulation */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono text-slate-500">
                <span>Compression Ratio</span>
                <span className="text-amber-400">74% Optimal</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-amber-500 to-yellow-300 h-full w-[74%]"></div>
              </div>
            </div>
          </div>

          {/* SEO & Meta Structure Card */}
          <div className="bg-slate-900/50 border border-slate-800 p-6 rounded-3xl relative overflow-hidden flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-mono text-slate-400">SEO & CRAWLABILITY</span>
                <BarChart3 className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="text-3xl font-black text-white mb-1">100 / 100</div>
              <p className="text-xs text-slate-400 mb-6">OpenGraph, Schema & Robots Indexing</p>
            </div>
            {/* Visual Bar Graph Simulation */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono text-slate-500">
                <span>Meta Validation</span>
                <span className="text-emerald-400">Passed</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full w-full"></div>
              </div>
            </div>
          </div>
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

      {/* Benchmark Comparison Section */}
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

      {/* Footer with Contact Info */}
      <footer className="border-t border-slate-800/80 bg-[#040609] py-16 px-6 mt-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
          <div>
            <div className="text-xl font-black text-white flex items-center gap-2 mb-4">
              <span className="w-3 h-3 bg-cyan-400 rounded-full inline-block"></span>
              Vexora
            </div>
            <p className="text-slate-400 text-sm leading-relaxed mb-4">
              Programmatic web auditing engine for developers who care about production health.
            </p>
            <div className="space-y-2 text-xs text-slate-400">
              <p className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-cyan-400" /> support@vexora.io</p>
              <p className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-cyan-400" /> Lahore, Pakistan</p>
            </div>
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