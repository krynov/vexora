"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { Mail, ArrowRight, ArrowLeft, Loader2, CheckCircle2 } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    try {
      // Replace with your actual password-reset call, e.g.:
      // await sendPasswordReset(email);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      setSent(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#0A0E14] px-4 py-12 text-[#E7E9EE] antialiased sm:px-6"
      style={{ fontFamily: "var(--font-sans, 'IBM Plex Sans', ui-sans-serif, system-ui, sans-serif)" }}
    >
      <div className="w-full max-w-md">
        <Link
          href="/sign-in"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-[#8B93A7] transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to sign in
        </Link>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-7 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
          {sent ? (
            <div className="text-center">
              <CheckCircle2 size={28} className="mx-auto text-emerald-400" />
              <h1 className="mt-3 text-xl font-semibold text-white">Check your inbox</h1>
              <p className="mt-1.5 text-sm text-[#8B93A7]">
                If an account exists for <span className="text-[#C6CAD6]">{email}</span>, a
                reset link is on its way.
              </p>
            </div>
          ) : (
            <>
              <h1 className="text-xl font-semibold text-white">Reset your password</h1>
              <p className="mt-1.5 text-sm text-[#8B93A7]">
                Enter your email and we'll send you a reset link.
              </p>

              <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-5">
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#C6CAD6]">
                    Email
                  </label>
                  <div className="relative">
                    <Mail
                      size={17}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6274]"
                    />
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full rounded-md border border-white/10 bg-white/[0.03] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-[#5B6274] outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-400 px-4 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0E14]"
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Sending
                    </>
                  ) : (
                    <>
                      Send reset link
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}