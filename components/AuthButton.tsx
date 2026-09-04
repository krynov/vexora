'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { User } from '@supabase/supabase-js';

export default function AuthButton() {
  const [user, setUser] = useState<User | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false); // Toggle between Sign In & Sign Up
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const getUser = async () => {
      const { data } = await supabase.auth.getUser();
      setUser(data.user);
    };
    getUser();

    const { data: authListener } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user ?? null);
    });

    return () => authListener.subscription.unsubscribe();
  }, []);

  const handleOAuthLogin = async (provider: 'github' | 'google') => {
    const redirectUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectUrl },
    });
    if (error) alert(error.message);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (isSignUp) {
      // Sign Up Flow
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });

      if (error) {
        alert(error.message);
      } else if (data.user) {
        alert("Account created successfully! If email confirmation is enabled on Supabase, please check your inbox.");
        setIsSignUp(false);
      }
    } else {
      // Sign In Flow
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        alert(error.message);
      } else {
        setIsOpen(false);
      }
    }

    setLoading(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (user) {
    return (
      <div className="flex items-center gap-3 bg-white/5 border border-white/10 px-3 py-1.5 rounded-xl backdrop-blur-md">
        {user.user_metadata?.avatar_url && (
          <img 
            src={user.user_metadata.avatar_url} 
            alt="User Avatar" 
            className="w-7 h-7 rounded-full border border-purple-500/50"
          />
        )}
        <span className="text-xs text-gray-200 font-medium max-w-[120px] truncate">
          {user.user_metadata?.full_name || user.email}
        </span>
        <button
          onClick={handleLogout}
          className="px-3 py-1 text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 font-medium rounded-lg border border-red-500/20 transition-all"
        >
          Sign Out
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => { setIsSignUp(false); setIsOpen(true); }}
        className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 hover:opacity-90 transition-all shadow-[0_0_25px_rgba(147,51,234,0.3)] border border-white/10 active:scale-95"
      >
        Sign In
      </button>

      {/* Heavy Immersive Fullscreen Overlay */}
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#05030a] backdrop-blur-3xl overflow-hidden p-4 md:p-8 animate-in fade-in duration-300">
          
          {/* Ambient Background Gradients */}
          <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-purple-600/20 rounded-full blur-[140px] pointer-events-none" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] bg-indigo-600/15 rounded-full blur-[160px] pointer-events-none" />
          
          {/* Main Modal Container */}
          <div className="relative w-full max-w-[1280px] h-[90vh] max-h-[820px] bg-[#090713]/90 border border-white/10 rounded-[28px] overflow-hidden shadow-[0_0_80px_rgba(0,0,0,0.8)] grid grid-cols-1 lg:grid-cols-12 backdrop-blur-2xl">
            
            {/* Top Navbar Header */}
            <div className="absolute top-0 left-0 right-0 z-20 flex justify-between items-center px-8 py-5 border-b border-white/[0.06] bg-black/20 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center shadow-[0_0_15px_rgba(168,85,247,0.4)]">
                  <span className="text-white font-black text-sm">⚡</span>
                </div>
                <span className="text-lg font-bold text-white tracking-wide">Vexora</span>
              </div>

              <div className="flex items-center gap-6">
                <span className="text-xs text-gray-400 hidden sm:block">Pricing</span>
                <button 
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-1.5 text-xs font-semibold text-gray-300 bg-white/5 hover:bg-white/10 hover:text-white rounded-xl border border-white/10 transition-all flex items-center gap-2 active:scale-95"
                >
                  <span>Close</span>
                  <span className="text-sm">✕</span>
                </button>
              </div>
            </div>

            {/* Left Column: Auth Panel */}
            <div className="lg:col-span-5 p-8 lg:p-12 pt-24 flex flex-col justify-center overflow-y-auto">
              <button 
                onClick={() => setIsOpen(false)} 
                className="text-xs text-gray-400 hover:text-white mb-6 flex items-center gap-2 w-fit group transition-colors"
              >
                <span className="group-hover:-translate-x-1 transition-transform">←</span> Back to Vexora
              </button>
              
              <h2 className="text-3xl font-extrabold text-white tracking-tight mb-1">
                {isSignUp ? 'Create an account' : 'Welcome back'}
              </h2>
              <p className="text-xs text-gray-400 mb-8 leading-relaxed">
                {isSignUp ? 'Enter your details below to create your Vexora workspace.' : 'Sign in to access your Vexora workspace and audit history.'}
              </p>

              {/* OAuth Buttons */}
              <div className="grid grid-cols-2 gap-3 mb-6">
                <button
                  onClick={() => handleOAuthLogin('google')}
                  className="flex items-center justify-center gap-2.5 py-3 px-4 bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-xl text-xs font-semibold text-white transition-all active:scale-[0.98]"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  <span>Google</span>
                </button>

                <button
                  onClick={() => handleOAuthLogin('github')}
                  className="flex items-center justify-center gap-2.5 py-3 px-4 bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-xl text-xs font-semibold text-white transition-all active:scale-[0.98]"
                >
                  <svg className="w-4 h-4 fill-current text-white" viewBox="0 0 24 24">
                    <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
                  </svg>
                  <span>GitHub</span>
                </button>
              </div>

              {/* Divider */}
              <div className="relative flex py-2 items-center mb-6">
                <div className="flex-grow border-t border-white/10"></div>
                <span className="flex-shrink mx-4 text-[10px] text-gray-500 uppercase tracking-widest font-mono">Or continue with</span>
                <div className="flex-grow border-t border-white/10"></div>
              </div>

              {/* Form */}
              <form onSubmit={handleEmailAuth} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1.5">Email address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.com"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-4 py-3 text-xs text-white placeholder:text-gray-600 focus:outline-none focus:border-purple-500/80 focus:ring-1 focus:ring-purple-500/80 transition-all font-mono"
                    required
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-medium text-gray-400">Password</label>
                    {!isSignUp && (
                      <a href="#" className="text-[11px] text-purple-400 hover:text-purple-300 transition-colors">Forgot password?</a>
                    )}
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white/[0.03] border border-white/10 rounded-xl px-4 py-3 text-xs text-white placeholder:text-gray-600 focus:outline-none focus:border-purple-500/80 focus:ring-1 focus:ring-purple-500/80 transition-all font-mono"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 text-white rounded-xl font-bold text-xs shadow-[0_0_25px_rgba(124,58,237,0.35)] hover:opacity-95 transition-all active:scale-[0.99] flex items-center justify-center gap-2 mt-2"
                >
                  <span>{loading ? (isSignUp ? 'Creating Account...' : 'Authenticating...') : (isSignUp ? 'Create Account' : 'Sign In')}</span>
                  <span>→</span>
                </button>
              </form>

              {/* Toggle Mode Link */}
              <div className="mt-6 text-center text-xs text-gray-500">
                {isSignUp ? (
                  <>
                    Already have an account?{' '}
                    <button onClick={() => setIsSignUp(false)} className="text-purple-400 hover:underline font-medium">
                      Sign in
                    </button>
                  </>
                ) : (
                  <>
                    Don't have an account?{' '}
                    <button onClick={() => setIsSignUp(true)} className="text-purple-400 hover:underline font-medium">
                      Create one
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Right Column: Visual Dashboard — real, product-relevant numbers only */}
            <div className="hidden lg:flex lg:col-span-7 flex-col justify-between p-12 pt-24 bg-gradient-to-br from-purple-950/20 via-black/40 to-purple-900/10 border-l border-white/10 relative overflow-hidden">
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-purple-500/10 rounded-full blur-[100px] pointer-events-none" />

              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-[11px] font-mono w-fit backdrop-blur-md shadow-inner">
                <span>⚡</span> Vexora Audit Engine v2.0
              </div>

              <div className="space-y-5 my-auto bg-black/40 border border-white/10 p-6 rounded-2xl backdrop-blur-xl shadow-2xl relative z-10">
                <div className="flex items-center justify-between text-xs text-gray-400 border-b border-white/10 pb-3">
                  <div className="flex gap-2">
                    <span className="w-3 h-3 rounded-full bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.5)]"></span>
                    <span className="w-3 h-3 rounded-full bg-yellow-500/80 shadow-[0_0_8px_rgba(234,179,8,0.5)]"></span>
                    <span className="w-3 h-3 rounded-full bg-emerald-500/80 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
                  </div>
                  <span className="font-mono text-[11px] tracking-wide text-gray-300">Recent Audit Activity</span>
                </div>

                {/*
                  TODO (backend): swap these for a real query against your audits table,
                  e.g. COUNT(*) of checks run per audit and AVG(duration_ms). Keep this
                  in sync with whatever you plug into app/login/page.tsx so the two
                  screens never show different numbers for the same thing.
                */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white/[0.03] border border-white/10 p-4 rounded-xl">
                    <div className="text-[11px] text-gray-400">Checks Per Audit</div>
                    <div className="text-2xl font-black text-white mt-1 font-mono">22</div>
                    <div className="text-[10px] text-emerald-400 mt-1 flex items-center gap-1 font-mono">
                      <span>✓</span> Security, SEO, Perf & more
                    </div>
                  </div>
                  <div className="bg-white/[0.03] border border-white/10 p-4 rounded-xl">
                    <div className="text-[11px] text-gray-400">Avg. Audit Time</div>
                    <div className="text-2xl font-black text-white mt-1 font-mono">~5s</div>
                    <div className="text-[10px] text-purple-400 mt-1 flex items-center gap-1 font-mono">
                      <span>⚡</span> Live fetch, not cached
                    </div>
                  </div>
                </div>

                <div className="bg-white/[0.03] border border-white/10 p-4 rounded-xl">
                  <div className="flex justify-between text-[11px] text-gray-400 mb-2">
                    <span>Scan Engine Status</span>
                    <span className="text-emerald-400 font-mono font-bold">Ready</span>
                  </div>
                  <div className="w-full bg-gray-900 rounded-full h-2 overflow-hidden border border-white/5">
                    <div className="bg-gradient-to-r from-purple-600 to-indigo-500 h-2 rounded-full w-full shadow-[0_0_12px_rgba(168,85,247,0.8)]"></div>
                  </div>
                </div>
              </div>

              <div className="relative z-10">
                <h3 className="text-lg font-extrabold text-white">Real Audits, Real Evidence</h3>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed max-w-lg">
                  Every score comes from a live fetch of your site — security headers, SEO signals,
                  performance and accessibility — with exact fixes you can ship today.
                </p>
              </div>

            </div>

          </div>
        </div>
      )}
    </>
  );
}