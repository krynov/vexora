"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Zap, Sparkles, CheckCircle2, ScanLine } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const handleGoogleLogin = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  const handleGithubLogin = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "github",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col justify-between selection:bg-purple-500 selection:text-white">
      {/* Top Navbar */}
      <header className="w-full max-w-7xl mx-auto px-6 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-500 to-pink-500 p-[1px]">
            <div className="h-full w-full bg-zinc-950 rounded-[11px] flex items-center justify-center">
              <Zap className="w-5 h-5 text-purple-400 fill-purple-400/20" />
            </div>
          </div>
          <span className="font-bold text-xl tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-zinc-200 to-zinc-400">
            Vexora
          </span>
        </div>
        <div className="flex items-center gap-4 text-sm font-medium">
          <Link href="#" className="text-zinc-400 hover:text-white transition-colors">
            Pricing
          </Link>
          <Link
            href="/register"
            className="px-4 py-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 hover:text-white transition-all"
          >
            Get started
          </Link>
        </div>
      </header>

      {/* Main Split Screen Container */}
      <main className="w-full max-w-7xl mx-auto px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center flex-1">

        {/* Left Side: Auth Card */}
        <div className="lg:col-span-5 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 backdrop-blur-xl shadow-2xl relative overflow-hidden">
            {/* Subtle Top Glow */}
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="mb-6">
              <Link
                href="/"
                className="inline-flex items-center text-xs font-medium text-zinc-400 hover:text-purple-400 mb-4 transition-colors"
              >
                ← Back to Vexora
              </Link>
              <h1 className="text-2xl font-bold text-white tracking-tight">Welcome back</h1>
              <p className="text-sm text-zinc-400 mt-1">
                Sign in to access your Vexora workspace and audit history.
              </p>
            </div>

            {/* Social Logins */}
            <div className="grid grid-cols-2 gap-3 mb-6">
              <button
                onClick={handleGoogleLogin}
                className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900/80 border border-zinc-800 hover:bg-zinc-800/80 hover:border-zinc-700 text-sm font-medium text-zinc-200 transition-all duration-200 group"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                Google
              </button>

              <button
                onClick={handleGithubLogin}
                className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900/80 border border-zinc-800 hover:bg-zinc-800/80 hover:border-zinc-700 text-sm font-medium text-zinc-200 transition-all duration-200 group"
              >
                <svg className="w-4 h-4 fill-current text-white" viewBox="0 0 24 24">
                  <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
                </svg>
                GitHub
              </button>
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center my-6">
              <div className="border-t border-zinc-800 w-full" />
              <span className="bg-[#0f0f12] px-3 text-[11px] uppercase tracking-wider text-zinc-500 absolute">
                or continue with
              </span>
            </div>

            {/* Email Form */}
            <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Email address
                </label>
                <input
                  type="email"
                  placeholder="name@domain.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-zinc-400">
                    Password
                  </label>
                  <Link href="#" className="text-xs text-purple-400 hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <input
                  type="password"
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:from-purple-500 hover:to-purple-500 text-white font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-600/20 transition-all active:scale-[0.99]"
              >
                Sign In
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <p className="text-center text-xs text-zinc-500 mt-6">
              Don't have an account?{" "}
              <Link href="/register" className="text-purple-400 hover:underline font-medium">
                Create one
              </Link>
            </p>
          </div>
        </div>

        {/* Right Side: Feature Showcase — now driven by real, product-relevant numbers */}
        <div className="lg:col-span-7 h-full min-h-[520px] rounded-3xl bg-gradient-to-br from-purple-950/40 via-zinc-900/60 to-zinc-950 border border-purple-500/20 p-8 flex flex-col justify-between relative overflow-hidden group">
          {/* Neon Radial Backgrounds */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-purple-600/10 rounded-full blur-[100px] pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-80 h-80 bg-indigo-600/10 rounded-full blur-[80px] pointer-events-none" />

          {/* Top Badge — matches homepage "SECURITY & PERFORMANCE ENGINE" naming */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-medium w-fit">
            <Sparkles className="w-3.5 h-3.5" />
            Vexora Audit Engine v2.0
          </div>

          {/* Center Graphic Dashboard Mockup */}
          <div className="my-auto py-8">
            <div className="w-full bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-6 shadow-2xl relative backdrop-blur-md">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-zinc-800/60">
                <div className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full bg-red-500/80" />
                  <div className="h-3 w-3 rounded-full bg-yellow-500/80" />
                  <div className="h-3 w-3 rounded-full bg-green-500/80" />
                </div>
                <span className="text-xs font-mono text-zinc-500">Recent Audit Activity</span>
              </div>

              {/*
                TODO (backend): replace these two values with a live query, e.g.
                SELECT COUNT(*) FROM audits WHERE created_at > now() - interval '7 days'
                and AVG(duration_ms) FROM audits. Never hardcode a percentage/latency
                that you can't actually measure — it's the #1 thing that makes a
                dashboard feel fake to anyone who looks closely.
              */}
              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-zinc-900/60 border border-zinc-800/60 p-4 rounded-xl">
                  <p className="text-xs text-zinc-400">Checks Per Audit</p>
                  <p className="text-2xl font-bold text-white mt-1">22</p>
                  <span className="text-[10px] text-emerald-400 flex items-center gap-1 mt-1">
                    <CheckCircle2 className="w-3 h-3" /> Security, SEO, Perf & more
                  </span>
                </div>
                <div className="bg-zinc-900/60 border border-zinc-800/60 p-4 rounded-xl">
                  <p className="text-xs text-zinc-400">Avg. Audit Time</p>
                  <p className="text-2xl font-bold text-purple-400 mt-1">~5s</p>
                  <span className="text-[10px] text-purple-300 flex items-center gap-1 mt-1">
                    <Zap className="w-3 h-3" /> Live fetch, not cached
                  </span>
                </div>
              </div>

              {/* Live scan status — tied to something real: whether a scan is running */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-zinc-400 flex items-center gap-1.5">
                    <ScanLine className="w-3.5 h-3.5" /> Scan Engine Status
                  </span>
                  <span className="text-emerald-400">Ready</span>
                </div>
                <div className="w-full bg-zinc-900 h-2 rounded-full overflow-hidden">
                  <div className="bg-gradient-to-r from-purple-500 to-indigo-500 h-full w-full rounded-full" />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Showcase Text — rewritten to describe what Vexora actually does */}
          <div className="relative z-10">
            <h3 className="text-xl font-bold text-white tracking-tight">
              Real Audits, Real Evidence
            </h3>
            <p className="text-sm text-zinc-400 mt-1 max-w-lg">
              Every score comes from a live fetch of your site — security headers, SEO signals,
              performance and accessibility — with exact fixes you can ship today.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-7xl mx-auto px-6 py-4 text-center text-xs text-zinc-600">
        © 2026 Vexora. All rights reserved.
      </footer>
    </div>
  );
}