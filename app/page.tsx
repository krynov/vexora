"use client";

import { useState } from "react";
import AuthButton from "@/components/AuthButton";
import { SlotAccordion, Slot } from "@/components/audit/SlotAccordion";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
} from "recharts";
import html2canvas from "html2canvas-pro";
import jsPDF from "jspdf";
import {
  Lock,
  Radio,
  Fingerprint,
  Gauge,
  Rocket,
  Megaphone,
  Building2,
  Check,
  Minus,
  X,
} from "lucide-react";

const TOTAL_CHECKS = 22;

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [auditData, setAuditData] = useState<any>(null);

  // Filter & Search states
  const [filterSeverity, setFilterSeverity] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState<boolean>(false);
  const [scoreTrend, setScoreTrend] = useState<string | null>(null);

  // URL Sanitizer Helper Function
  const cleanAndValidateUrl = (rawUrl: string): string | null => {
    let formatted = rawUrl.trim();
    if (!formatted) return null;

    if (!/^https?:\/\//i.test(formatted)) {
      formatted = `https://${formatted}`;
    }

    try {
      const parsed = new URL(formatted);
      if (parsed.hostname.includes(".")) {
        return parsed.href;
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleAudit = async (e: React.FormEvent) => {
    e.preventDefault();

    const formattedUrl = cleanAndValidateUrl(url);
    if (!formattedUrl) {
      alert("Please enter a valid URL (e.g. github.com or https://github.com/)");
      return;
    }

    setUrl(formattedUrl);
    setLoading(true);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: formattedUrl }),
      });

      const data = await res.json();
      if (res.ok) {
        setAuditData(data);
        handleHistoryTrend(formattedUrl, data.score);
      } else {
        alert(data.error || "Failed to audit site");
      }
    } catch (err) {
      console.error(err);
      alert("Error running audit");
    } finally {
      setLoading(false);
    }
  };

  // LocalStorage Trend calculation
  const handleHistoryTrend = (scannedUrl: string, currentScore: number) => {
    try {
      const storageKey = `audit_history_${scannedUrl.trim().toLowerCase()}`;
      const previous = localStorage.getItem(storageKey);
      if (previous) {
        const prevScore = parseFloat(previous);
        const diff = currentScore - prevScore;
        if (diff > 0) {
          setScoreTrend(`+${(diff / 10).toFixed(1)} Score Improved`);
        } else if (diff < 0) {
          setScoreTrend(`${(diff / 10).toFixed(1)} Score Dropped`);
        } else {
          setScoreTrend("No Score Change");
        }
      } else {
        setScoreTrend("First Scan Recorded");
      }
      localStorage.setItem(storageKey, currentScore.toString());
    } catch (e) {
      console.error("Storage error:", e);
    }
  };

  const getFixableSlots = () => {
    if (!auditData || !auditData.categories) return [];
    const categories = auditData.categories;
    const allSlots: Slot[] = [];

    Object.values(categories).forEach((cat: any) => {
      if (cat?.slots && Array.isArray(cat.slots)) {
        cat.slots.forEach((s: Slot) => {
          if (!s.passed) allSlots.push(s);
        });
      }
    });

    return allSlots;
  };

  const failedSlots = getFixableSlots();
  const scoreOutOfTen = auditData ? ((auditData.score / 100) * 10).toFixed(1) : "0.0";

  // Filtered slots for Action Items
  const filteredFailedSlots = failedSlots.filter((slot) => {
    const matchesSev =
      filterSeverity === "ALL" || slot.severity?.toUpperCase() === filterSeverity;
    const matchesSearch =
      slot.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      slot.details.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSev && matchesSearch;
  });

  const getSeverityStyle = (severity: string) => {
    const sev = severity?.toLowerCase();
    if (sev === "critical") return "bg-red-950/60 text-red-400 border-red-800/80";
    if (sev === "warning") return "bg-amber-950/60 text-amber-400 border-amber-800/80";
    return "bg-blue-950/60 text-blue-400 border-blue-800/80";
  };

  // Clipboard functionality
  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Generate Bash/CLI Patch Script
  const generateCLIAnswers = () => {
    const scripts = failedSlots
      .map(
        (s, idx) =>
          `# Fix ${idx + 1}: ${s.title}\n# Severity: ${s.severity}\n${
            s.codeFix || "# Manual action required"
          }`
      )
      .join("\n\n");

    const fullScript = `#!/bin/bash\n# Auto-generated Patch Script for ${url}\n# Total Fixes: ${failedSlots.length}\n\n${scripts}`;
    navigator.clipboard.writeText(fullScript);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2500);
  };

  // Improved Export PDF Engine
  const exportPDF = async () => {
    const element = document.getElementById("audit-report-container");
    if (!element) return;

    try {
      const noPrintElements = element.querySelectorAll<HTMLElement>(".no-print");
      noPrintElements.forEach((el) => (el.style.display = "none"));

      const accordions = element.querySelectorAll<HTMLDetailsElement>("details");
      accordions.forEach((acc) => acc.setAttribute("open", "true"));

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#07090e",
      });

      noPrintElements.forEach((el) => (el.style.display = ""));
      accordions.forEach((acc) => acc.removeAttribute("open"));

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Audit-Report-${url.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`);
    } catch (err) {
      console.error("PDF Export error details:", err);
      alert("Failed to export PDF. Please check browser console for detailed logs.");
    }
  };

  // Chart Dataset Preparation
  const chartData = auditData?.categories
    ? [
        { subject: "Security", A: auditData.categories.security?.score || 0 },
        { subject: "SEO", A: auditData.categories.seo?.score || 0 },
        { subject: "Performance", A: auditData.categories.performance?.score || 0 },
        { subject: "UX", A: auditData.categories.ux?.score || 0 },
        { subject: "Speed", A: auditData.categories.speed?.score || 0 },
        { subject: "Accessibility", A: auditData.categories.accessibility?.score || 0 },
        { subject: "AI Copy", A: auditData.categories.aiCopy?.score || 0 },
        { subject: "SSL", A: auditData.categories.sslExpiry?.score || 0 },
      ]
    : [];

  return (
    <main className="min-h-screen bg-[#07090e] text-slate-100 font-sans relative overflow-x-hidden">
      {/* Single quiet ambient glow — the one bold accent this page spends */}
      <div
        aria-hidden
        className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-cyan-500/[0.07] blur-[160px] rounded-full"
      />

      <div className="relative z-10">
        {/* ================= NAV ================= */}
        <header className="max-w-6xl mx-auto px-6 md:px-10 flex justify-between items-center py-6">
          <span className="text-lg font-bold bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">
            Vexora
          </span>
          <div className="flex items-center gap-6">
            <a
              href="#pricing"
              className="text-sm text-slate-400 hover:text-slate-100 transition-colors hidden sm:block"
            >
              Pricing
            </a>
            <div className="no-print">
              <AuthButton />
            </div>
          </div>
        </header>

        {/* ================= HERO ================= */}
        <section className="max-w-3xl mx-auto text-center px-6 pt-10 pb-16">
          <div className="inline-block px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-mono mb-6">
            Vexora Security & Performance Engine v2.0
          </div>
          <h1 className="text-4xl md:text-6xl font-black leading-[1.05] tracking-tight bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
            Instant site audits.
            <br />
            Zero guesswork.
          </h1>
          <p className="text-slate-400 text-base md:text-lg max-w-xl mx-auto mt-5">
            A {TOTAL_CHECKS}-point deep analysis of security, performance, SEO and
            accessibility — every finding backed by a real fetch, with the exact fix
            attached.
          </p>

          <form
            onSubmit={handleAudit}
            className="flex flex-col sm:flex-row gap-3 mt-9 max-w-xl mx-auto"
          >
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Enter URL (e.g., github.com)"
              className="flex-1 bg-slate-900/90 border border-slate-800 rounded-xl px-5 py-3.5 text-white focus:outline-none focus:border-cyan-500/80 shadow-inner font-mono text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-7 py-3.5 rounded-xl disabled:opacity-50 transition shadow-[0_0_20px_rgba(6,182,212,0.25)] text-sm whitespace-nowrap"
            >
              {loading ? "Scanning…" : "Analyze Now"}
            </button>
          </form>

          <button
            disabled
            title="Coming soon"
            className="inline-flex items-center gap-2 mt-4 text-xs text-slate-600 border border-slate-800/80 rounded-full px-3.5 py-1.5 cursor-not-allowed"
          >
            <Lock className="w-3 h-3" />
            Compare with competitor
          </button>
        </section>

        {/* ================= AUDIT REPORT (existing functionality, unchanged) ================= */}
        {auditData && (
          <div id="audit-report-container" className="max-w-7xl mx-auto px-6 mt-2 mb-20 space-y-8">
            {/* Executive Bar & Action Tools */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-slate-900/40 p-4 border border-slate-800 rounded-2xl backdrop-blur-sm">
              <div className="flex items-center gap-3">
                <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-xs font-mono text-slate-300">
                  Target: <strong className="text-cyan-400">{url}</strong>
                </span>
                {scoreTrend && (
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800">
                    {scoreTrend}
                  </span>
                )}
              </div>

              <div className="flex gap-2 no-print">
                <button
                  onClick={generateCLIAnswers}
                  className="bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-mono px-4 py-2 rounded-xl border border-slate-700 transition flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 00-2 2z"
                    />
                  </svg>
                  {copiedScript ? "Script Copied!" : "Generate CLI Patch"}
                </button>

                <button
                  onClick={exportPDF}
                  className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs font-mono px-4 py-2 rounded-xl transition shadow-[0_0_15px_rgba(6,182,212,0.2)] flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  Export PDF
                </button>
              </div>
            </div>

            {/* Top Score Banner + Radar Chart View */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-center backdrop-blur-md">
                <div>
                  <span className="text-xs font-mono text-cyan-400">Overall System Index</span>
                  <h2 className="text-2xl font-bold text-slate-100 mt-1">Audit Score Rating</h2>
                  <p className="text-slate-400 text-sm mt-1">
                    Passed{" "}
                    <span className="text-emerald-400 font-mono font-bold">
                      {auditData.passedChecks}
                    </span>{" "}
                    of{" "}
                    <span className="font-mono font-bold">{auditData.totalChecks}</span>{" "}
                    technical validation slots
                  </p>
                </div>

                <div className="mt-4 md:mt-0 flex items-center justify-center bg-slate-950/80 px-8 py-5 rounded-2xl border border-cyan-500/30">
                  <div className="text-center font-mono">
                    <div className="text-3xl font-black text-cyan-400 tracking-tight">
                      {scoreOutOfTen} <span className="text-slate-500 font-normal">/</span> 10.0
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col justify-center items-center h-[200px]">
                <span className="text-[11px] font-mono text-slate-400 mb-1">
                  Vector Metrics Visualizer
                </span>
                <div className="w-full h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart cx="50%" cy="50%" outerRadius="65%" data={chartData}>
                      <PolarGrid stroke="#1e293b" />
                      <PolarAngleAxis dataKey="subject" stroke="#94a3b8" tick={{ fontSize: 9 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} stroke="#334155" tick={false} />
                      <Radar name="Score" dataKey="A" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.35} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Category Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {auditData.categories?.security && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-cyan-950 text-cyan-400 border border-cyan-800 px-2 py-0.5 rounded">
                        SEC
                      </span>
                      <h3 className="text-base font-bold text-slate-200">Security Architecture</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.security.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.security.slots} />
                </div>
              )}

              {auditData.categories?.seo && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-teal-950 text-teal-400 border border-teal-800 px-2 py-0.5 rounded">
                        SEO
                      </span>
                      <h3 className="text-base font-bold text-slate-200">SEO & Metadata</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.seo.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.seo.slots} />
                </div>
              )}

              {auditData.categories?.performance && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded">
                        PERF
                      </span>
                      <h3 className="text-base font-bold text-slate-200">Performance & Assets</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.performance.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.performance.slots} />
                </div>
              )}

              {auditData.categories?.ux && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-indigo-950 text-indigo-400 border border-indigo-800 px-2 py-0.5 rounded">
                        UX
                      </span>
                      <h3 className="text-base font-bold text-slate-200">UX & Viewport</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.ux.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.ux.slots} />
                </div>
              )}

              {auditData.categories?.speed && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-blue-950 text-blue-400 border border-blue-800 px-2 py-0.5 rounded">
                        SPD
                      </span>
                      <h3 className="text-base font-bold text-slate-200">Speed & Caching</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.speed.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.speed.slots} />
                </div>
              )}

              {auditData.categories?.accessibility && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-purple-950 text-purple-400 border border-purple-800 px-2 py-0.5 rounded">
                        A11Y
                      </span>
                      <h3 className="text-base font-bold text-slate-200">Accessibility Standard</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.accessibility.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.accessibility.slots} />
                </div>
              )}

              {auditData.categories?.aiCopy && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-sky-950 text-sky-400 border border-sky-800 px-2 py-0.5 rounded">
                        AI
                      </span>
                      <h3 className="text-base font-bold text-slate-200">AI & Structural Copy</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.aiCopy.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.aiCopy.slots} />
                </div>
              )}

              {auditData.categories?.sslExpiry && (
                <div className="bg-slate-900/50 border border-slate-800/90 p-5 rounded-2xl backdrop-blur-sm">
                  <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono bg-amber-950 text-amber-400 border border-amber-800 px-2 py-0.5 rounded">
                        SSL
                      </span>
                      <h3 className="text-base font-bold text-slate-200">SSL & Handshake</h3>
                    </div>
                    <span className="text-xs font-mono text-slate-400">
                      {auditData.categories.sslExpiry.score}%
                    </span>
                  </div>
                  <SlotAccordion slots={auditData.categories.sslExpiry.slots} />
                </div>
              )}
            </div>

            {/* Required Action Items */}
            <div className="bg-[#0e0708] border border-red-900/40 rounded-2xl p-6 md:p-8 mt-4 shadow-2xl">
              <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-red-900/30 pb-4 mb-6 gap-4">
                <div>
                  <h2 className="text-xl font-bold text-red-500 flex items-center gap-2">
                    <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Required Action Items & Fixes
                  </h2>
                  <p className="text-slate-400 text-xs mt-1">
                    The following checks failed or require attention. Apply these recommended
                    patches to reach 100% score.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Filter fixes..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="bg-slate-950 border border-slate-800 text-xs px-3 py-1.5 rounded-lg text-slate-300 focus:outline-none focus:border-red-500/80"
                  />
                  <select
                    value={filterSeverity}
                    onChange={(e) => setFilterSeverity(e.target.value)}
                    className="bg-slate-950 border border-slate-800 text-xs px-3 py-1.5 rounded-lg text-slate-300 focus:outline-none focus:border-red-500/80 font-mono"
                  >
                    <option value="ALL">All severities</option>
                    <option value="CRITICAL">Critical only</option>
                    <option value="WARNING">Warning only</option>
                    <option value="INFO">Info only</option>
                  </select>

                  <span className="text-xs font-mono bg-red-950/80 border border-red-800/60 px-3 py-1 rounded-full text-red-400 font-semibold">
                    {filteredFailedSlots.length} Fixes Shown
                  </span>
                </div>
              </div>

              {filteredFailedSlots.length === 0 ? (
                <div className="p-4 bg-emerald-950/20 border border-emerald-800/50 rounded-xl text-emerald-400 text-sm font-mono">
                  System status optimal. Zero vulnerabilities detected matching the filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {filteredFailedSlots.map((slot) => (
                    <div
                      key={`fix-${slot.id}`}
                      className="bg-[#0b0f19] border border-slate-800/90 rounded-xl p-5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
                          <h4 className="font-bold text-slate-100 text-sm">{slot.title}</h4>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded border uppercase tracking-wider ${getSeverityStyle(
                            slot.severity
                          )}`}
                        >
                          {slot.severity}
                        </span>
                      </div>

                      <p className="text-slate-300 text-xs leading-relaxed mt-0.5">{slot.details}</p>

                      {slot.codeFix && (
                        <div className="mt-2">
                          <div className="flex justify-between items-center mb-1.5">
                            <div className="text-[11px] text-cyan-400 font-mono font-medium">
                              Fix / Implementation Snippet:
                            </div>
                            <button
                              onClick={() => copyToClipboard(slot.codeFix!, slot.id)}
                              className="text-[10px] font-mono bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 px-2.5 py-0.5 rounded transition no-print"
                            >
                              {copiedId === slot.id ? "Copied!" : "Copy Snippet"}
                            </button>
                          </div>
                          <pre className="p-3 bg-[#040810] border border-slate-800/90 rounded-lg text-emerald-400 font-mono text-xs overflow-x-auto">
                            {slot.codeFix}
                          </pre>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= WHY IT'S DIFFERENT ================= */}
        <section className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-t border-slate-900">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl md:text-3xl font-bold text-slate-100">
              Built to be checked, not just believed
            </h2>
            <p className="text-slate-400 text-sm mt-3">
              Most audit tools ask you to trust a score. Vexora shows its work.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm hover:border-cyan-800/60 transition-colors">
              <Radio className="w-5 h-5 text-cyan-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Live, not cached</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Every audit fetches your site fresh, right now — headers, HTML and
                assets pulled live, not read from a stale snapshot from last week.
              </p>
            </div>
            <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm hover:border-cyan-800/60 transition-colors">
              <Fingerprint className="w-5 h-5 text-cyan-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Deterministic scoring</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                The same page scores the same way twice. No randomized weighting,
                no score that moves just because you refreshed the page.
              </p>
            </div>
            <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm hover:border-cyan-800/60 transition-colors">
              <Gauge className="w-5 h-5 text-cyan-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Transparent limits</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Free plan limits are stated up front — no surprise paywalls
                hiding inside a report you already paid attention to.
              </p>
            </div>
          </div>
        </section>

        {/* ================= WHO IT'S FOR ================= */}
        <section className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-t border-slate-900">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl md:text-3xl font-bold text-slate-100">
              Made for people who ship sites, not just look at them
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="rounded-2xl p-6 border border-slate-800/80 bg-slate-900/30">
              <Rocket className="w-5 h-5 text-emerald-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Indie makers</h3>
              <ul className="text-slate-400 text-sm space-y-1.5">
                <li>Ship fixes without hiring an SEO consultant</li>
                <li>Copy/paste exact code, no interpretation needed</li>
                <li>Track score over time as you improve</li>
              </ul>
            </div>
            <div className="rounded-2xl p-6 border border-slate-800/80 bg-slate-900/30">
              <Megaphone className="w-5 h-5 text-emerald-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Marketers</h3>
              <ul className="text-slate-400 text-sm space-y-1.5">
                <li>Diagnose why a landing page underperforms</li>
                <li>Export a client-ready PDF in one click</li>
                <li>Spot metadata gaps hurting click-through</li>
              </ul>
            </div>
            <div className="rounded-2xl p-6 border border-slate-800/80 bg-slate-900/30">
              <Building2 className="w-5 h-5 text-emerald-400 mb-4" />
              <h3 className="font-semibold text-slate-100 mb-2">Agencies & freelancers</h3>
              <ul className="text-slate-400 text-sm space-y-1.5">
                <li>Run audits across every client site in minutes</li>
                <li>Hand off a CLI patch script your devs can run</li>
                <li>White-label reports for client delivery</li>
              </ul>
            </div>
          </div>
        </section>

        {/* ================= PRICING / COMPARISON ================= */}
        <section id="pricing" className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-t border-slate-900">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl md:text-3xl font-bold text-slate-100">Free vs. paid</h2>
            <p className="text-slate-400 text-sm mt-3">
              Start free. Upgrade only once you need more audits or history.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800/80">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="border-b border-slate-800/80 bg-slate-900/40">
                  <th className="text-left font-medium text-slate-400 px-5 py-4">Feature</th>
                  <th className="text-center font-semibold text-slate-200 px-5 py-4">Free</th>
                  <th className="text-center font-semibold text-cyan-400 px-5 py-4">Standard</th>
                  <th className="text-center font-semibold text-emerald-400 px-5 py-4">Pro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {[
                  { label: "Audits per day", free: "2", std: "50", pro: "Unlimited" },
                  { label: `${TOTAL_CHECKS}-point full audit`, free: true, std: true, pro: true },
                  { label: "PDF export", free: true, std: true, pro: true },
                  { label: "CLI patch generation", free: false, std: true, pro: true },
                  { label: "Score history & trends", free: false, std: true, pro: true },
                  { label: "Competitor comparison", free: false, std: false, pro: true },
                  { label: "White-label reports", free: false, std: false, pro: true },
                  { label: "Team seats", free: "1", std: "3", pro: "Unlimited" },
                ].map((row, i) => (
                  <tr key={i} className="hover:bg-slate-900/30 transition-colors">
                    <td className="px-5 py-4 text-slate-300">{row.label}</td>
                    {[row.free, row.std, row.pro].map((val, j) => (
                      <td key={j} className="px-5 py-4 text-center">
                        {typeof val === "boolean" ? (
                          val ? (
                            <Check className="w-4 h-4 text-emerald-400 inline" />
                          ) : (
                            <X className="w-4 h-4 text-slate-700 inline" />
                          )
                        ) : (
                          <span className="text-slate-300 font-mono text-xs">{val}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ================= SEO CONTENT DROP ================= */}
        <section className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-t border-slate-900">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            <div>
              <h3 className="font-semibold text-slate-100 mb-2">Technical SEO checks</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Vexora inspects crawlability signals directly from your live HTML —
                title tags, meta descriptions, canonical tags, structured data,
                robots.txt and sitemap.xml — flagging anything that would keep
                search engines from indexing or understanding your page correctly.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-100 mb-2">Website performance</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Response time, compression, image weight and render-blocking
                scripts are measured against the same page a real visitor loads —
                so the fixes you get actually move the needle on load speed, not
                a synthetic lab score.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-100 mb-2">Accessibility checks</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Keyboard navigation, alt attributes, ARIA landmarks and color
                contrast are checked against real markup, helping you catch
                barriers that block screen-reader and keyboard-only users before
                they ship to production.
              </p>
            </div>
          </div>
        </section>

        {/* ================= FOOTER ================= */}
        <footer className="border-t border-slate-900">
          <div className="max-w-6xl mx-auto px-6 md:px-10 py-14">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-8">
              <div className="col-span-2">
                <span className="text-lg font-bold bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                  Vexora
                </span>
                <p className="text-slate-500 text-sm mt-3 max-w-xs">
                  A {TOTAL_CHECKS}-point website audit engine for security,
                  performance, SEO and accessibility.
                </p>
              </div>

              <div>
                <h4 className="text-slate-300 text-sm font-medium mb-3">Product</h4>
                <ul className="space-y-2 text-sm text-slate-500">
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Features</a></li>
                  <li><a href="#pricing" className="hover:text-slate-300 transition-colors">Pricing</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Sample report</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Methodology</a></li>
                </ul>
              </div>

              <div>
                <h4 className="text-slate-300 text-sm font-medium mb-3">Company</h4>
                <ul className="space-y-2 text-sm text-slate-500">
                  <li><a href="#" className="hover:text-slate-300 transition-colors">About</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Blog</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Contact</a></li>
                </ul>
              </div>

              <div>
                <h4 className="text-slate-300 text-sm font-medium mb-3">Legal</h4>
                <ul className="space-y-2 text-sm text-slate-500">
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Privacy policy</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Terms of service</a></li>
                  <li><a href="#" className="hover:text-slate-300 transition-colors">Trust center</a></li>
                </ul>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-between items-center gap-3 border-t border-slate-900 mt-10 pt-6">
              <span className="text-xs text-slate-600">© 2026 Vexora. All rights reserved.</span>
              <span className="text-xs text-slate-600 flex items-center gap-1">
                <Minus className="w-3 h-3" /> Built by the Vexora team
              </span>
            </div>
          </div>
        </footer>
      </div>
    </main>
  );
}