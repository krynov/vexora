import Link from "next/link";
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer } from "recharts";

export default function SampleReport() {
  const mockData = [
    { subject: "Security", A: 90 }, { subject: "SEO", A: 85 },
    { subject: "Performance", A: 70 }, { subject: "UX", A: 95 },
    { subject: "Speed", A: 65 }, { subject: "Accessibility", A: 100 },
  ];

  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 py-20 px-6">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-3xl md:text-4xl font-bold mb-4 text-center">Interactive Sample Report</h1>
        <p className="text-slate-400 text-center mb-12">See exactly what a Vexora audit looks like before you scan.</p>
        
        {/* Mock Report UI */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 backdrop-blur-sm pointer-events-none opacity-80">
          <div className="flex justify-between items-center mb-8 border-b border-slate-800 pb-4">
            <div>
              <span className="text-cyan-400 font-mono text-sm">Target: example.com</span>
              <h2 className="text-2xl font-bold mt-1">Audit Score Rating</h2>
            </div>
            <div className="text-3xl font-black text-cyan-400">8.5 <span className="text-slate-500 text-xl font-normal">/ 10</span></div>
          </div>

          <div className="h-[300px] w-full flex justify-center items-center">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="70%" data={mockData}>
                <PolarGrid stroke="#1e293b" />
                <PolarAngleAxis dataKey="subject" stroke="#94a3b8" tick={{ fontSize: 12 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} stroke="#334155" tick={false} />
                <Radar name="Score" dataKey="A" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.35} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="mt-12 text-center">
          <Link href="/" className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-8 py-3 rounded-xl transition">
            Generate Your Own Report
          </Link>
        </div>
      </div>
    </main>
  );
}