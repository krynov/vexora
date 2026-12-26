"use client";

import { useCallback, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Download,
  FileJson,
  FileText,
  Loader2,
  Share2,
} from "lucide-react";
import type { AuditResult } from "@/lib/audit/types";
import { reportFileName, reportToJson, reportToMarkdown } from "@/lib/report/format";
import { saveReport } from "@/lib/report/store";
import { saveReportToCloud } from "@/lib/report/cloud";
import { ShareReportModal } from "@/components/share-report-modal";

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

export function ReportActions({ result }: { result: AuditResult }) {
  const [saved, setSaved] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [message, setMessage] = useState("");

  const closeShare = useCallback(() => setShareOpen(false), []);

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
        <button
          type="button"
          onClick={() => {
            setShareOpen(true);
            setMessage("");
          }}
          aria-haspopup="dialog"
          aria-expanded={shareOpen}
          className={buttonClass}
        >
          <Share2 size={14} />
          Share &amp; badge
        </button>
      </div>

      {message && (
        <p role="status" className="mt-2 text-xs text-slate-400">
          {message}
        </p>
      )}

      {shareOpen && <ShareReportModal result={result} onClose={closeShare} />}
    </div>
  );
}
