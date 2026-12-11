"use client";

import { useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Loader2,
  Share2,
} from "lucide-react";
import type { AuditResult } from "@/lib/audit/types";
import { reportFileName, reportToJson, reportToMarkdown } from "@/lib/report/format";
import { htmlBadge, markdownBadge, shareUrl } from "@/lib/report/share";
import { saveReport } from "@/lib/report/store";
import { saveReportToCloud } from "@/lib/report/cloud";

function download(text: string, filename: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const buttonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-60";

interface SharePanel {
  link: string;
  markdown: string;
  html: string;
}

export function ReportActions({ result }: { result: AuditResult }) {
  const [saved, setSaved] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [share, setShare] = useState<SharePanel | null>(null);
  const [copiedKey, setCopiedKey] = useState("");

  function handleShare() {
    const origin = window.location.origin;
    const link = shareUrl(origin, result);
    setShare({
      link,
      markdown: markdownBadge(origin, result, link),
      html: htmlBadge(origin, result, link),
    });
    setMessage("");
  }

  function copyValue(key: string, value: string) {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1500);
    });
  }

  function handleSave() {
    const report = saveReport(result);
    if (report) {
      setSaved(true);
      setMessage(
        "Saved in this browser. Account sync runs automatically when cloud storage is available."
      );
      void saveReportToCloud(report);
    } else {
      setMessage("Couldn't save — this browser's storage is full or blocked.");
    }
  }

  async function handlePdf() {
    setPdfBusy(true);
    setMessage("");
    try {
      const { downloadReportPdf } = await import("@/lib/report/pdf");
      await downloadReportPdf(result);
    } catch {
      setMessage("PDF export failed. Try the JSON or Markdown export instead.");
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saved}
          className={`${buttonClass} ${
            saved ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : ""
          }`}
        >
          {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
          {saved ? "Saved" : "Save report"}
        </button>
        <button type="button" onClick={handlePdf} disabled={pdfBusy} className={buttonClass}>
          {pdfBusy ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
          {pdfBusy ? "Building PDF" : "PDF"}
        </button>
        <button
          type="button"
          onClick={() =>
            download(reportToJson(result), reportFileName(result, "json"), "application/json")
          }
          className={buttonClass}
        >
          <FileJson size={14} />
          JSON
        </button>
        <button
          type="button"
          onClick={() =>
            download(reportToMarkdown(result), reportFileName(result, "md"), "text/markdown")
          }
          className={buttonClass}
        >
          <Download size={14} />
          Markdown
        </button>
        <button type="button" onClick={handleShare} className={buttonClass}>
          <Share2 size={14} />
          Share &amp; badge
        </button>
      </div>

      {share && (
        <div className="mt-3 rounded-lg border border-white/10 bg-black/30 p-3">
          <p className="text-xs font-semibold text-white">Share &amp; score badge</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            The link carries only scores, category names and top fixes in the URL fragment — no
            account details. Paste the Markdown or HTML badge into a README.
          </p>
          {(
            [
              ["link", "Share link", share.link],
              ["markdown", "Markdown badge", share.markdown],
              ["html", "HTML badge", share.html],
            ] as const
          ).map(([key, label, value]) => (
            <div key={key} className="mt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
                <button
                  type="button"
                  onClick={() => copyValue(key, value)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                >
                  {copiedKey === key ? <Check size={12} /> : <Copy size={12} />}
                  {copiedKey === key ? "Copied" : "Copy"}
                </button>
              </div>
              <pre className="mt-1 max-h-24 overflow-auto rounded border border-white/10 bg-black/40 p-2 text-[10px] leading-relaxed text-slate-300">
                <code className="whitespace-pre-wrap break-all">{value}</code>
              </pre>
            </div>
          ))}
        </div>
      )}

      {message && (
        <p role="status" className="mt-2 text-xs text-slate-400">
          {message}
        </p>
      )}
    </div>
  );
}
