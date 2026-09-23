import { Shield, Zap, Search, Layout, Cpu, Lock } from "lucide-react";
import Link from "next/link";

export default function Features() {
  const features = [
    { icon: <Shield />, title: "Security Architecture", desc: "Deep checks for CORS, CSP headers, and vulnerabilities." },
    { icon: <Search />, title: "SEO & Metadata", desc: "Ensures your meta tags and robots.txt are perfectly configured." },
    { icon: <Zap />, title: "Speed & Performance", desc: "Analyzes asset sizes, caching headers, and TTFB metrics." },
    { icon: <Layout />, title: "UX & Accessibility", desc: "Validates contrast, ARIA labels, and viewport scaling." },
    { icon: <Cpu />, title: "AI-Powered Fixes", desc: "Get instant CLI scripts and code snippets to patch issues." },
    { icon: <Lock />, title: "SSL Verification", desc: "Checks handshake integrity and certificate expiration." },
  ];

  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 py-20 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-16">
          <h1 className="text-4xl md:text-5xl font-black mb-4 bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">
            Unmatched Audit Capabilities
          </h1>
          <p className="text-slate-400 max-w-2xl mx-auto text-lg">
            Vexora doesn't just guess. It performs deep, live deterministic analysis across multiple vectors.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((f, i) => (
            <div key={i} className="bg-slate-900/40 border border-slate-800 p-8 rounded-2xl hover:border-cyan-500/50 transition">
              <div className="text-cyan-400 mb-4 bg-cyan-950/50 w-12 h-12 flex items-center justify-center rounded-xl border border-cyan-800/50">
                {f.icon}
              </div>
              <h3 className="text-xl font-bold mb-2">{f.title}</h3>
              <p className="text-slate-400 text-sm leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-16 text-center">
          <Link href="/" className="inline-block bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-8 py-3 rounded-xl transition shadow-[0_0_20px_rgba(6,182,212,0.25)]">
            Start Free Audit
          </Link>
        </div>
      </div>
    </main>
  );
}