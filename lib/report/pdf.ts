import type { AuditResult, CheckStatus } from "@/lib/audit/types";
import { categorySummary, formatDate, reportFileName } from "./format";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 46;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const INK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [226, 232, 240];
const AMBER: [number, number, number] = [240, 180, 41];
const AMBER_DARK: [number, number, number] = [146, 64, 14];
const GREEN: [number, number, number] = [5, 150, 105];
const RED: [number, number, number] = [190, 18, 60];

const STATUS_LABEL: Record<CheckStatus, string> = {
  pass: "PASS",
  warn: "WARN",
  fail: "FAIL",
  skipped: "SKIP",
};

function statusColor(status: CheckStatus): [number, number, number] {
  if (status === "pass") return GREEN;
  if (status === "fail") return RED;
  if (status === "warn") return AMBER_DARK;
  return MUTED;
}

/** jsPDF's built-in fonts are WinAnsi; swap typographic characters first. */
function clean(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/[^\t\n\r\x20-\xff]/g, "?");
}

export async function downloadReportPdf(result: AuditResult): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });

  let y = MARGIN;

  function newPage() {
    doc.addPage();
    y = MARGIN;
  }

  function ensure(height: number) {
    if (y + height > PAGE_HEIGHT - 52) newPage();
  }

  function paragraph(
    text: string,
    options: {
      size?: number;
      color?: [number, number, number];
      font?: "helvetica" | "courier";
      style?: "normal" | "bold" | "italic";
      lineGap?: number;
      x?: number;
      width?: number;
    } = {}
  ) {
    const {
      size = 10,
      color = INK,
      font = "helvetica",
      style = "normal",
      lineGap = 3.2,
      x = MARGIN,
      width = CONTENT_WIDTH,
    } = options;
    doc.setFont(font, style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(clean(text), width) as string[];
    const lineHeight = size + lineGap;
    for (const line of lines) {
      ensure(lineHeight);
      doc.text(line, x, y + size);
      y += lineHeight;
    }
    return lines.length * lineHeight;
  }

  function rule(spaceBefore = 10, spaceAfter = 10) {
    ensure(spaceBefore + spaceAfter);
    y += spaceBefore;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.7);
    doc.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
    y += spaceAfter;
  }

  // ---------- cover band ----------
  doc.setFillColor(9, 12, 19);
  doc.rect(0, 0, PAGE_WIDTH, 126, "F");
  doc.setFillColor(...AMBER);
  doc.rect(0, 122, PAGE_WIDTH, 4, "F");

  // mark
  doc.setFillColor(...AMBER);
  doc.roundedRect(MARGIN, 34, 34, 34, 8, 8, "F");
  doc.setDrawColor(9, 12, 19);
  doc.setLineWidth(3.2);
  doc.line(MARGIN + 9, 42, MARGIN + 17, 58);
  doc.line(MARGIN + 17, 58, MARGIN + 25, 42);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("VEXORA", MARGIN + 48, 52);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(190, 198, 214);
  doc.text("Live website audit report", MARGIN + 48, 66);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(clean(result.hostname), MARGIN, 104);

  // score pill
  const score = result.overallScore;
  doc.setFillColor(score >= 8 ? 16 : score >= 5 ? 120 : 136, score >= 8 ? 122 : score >= 5 ? 53 : 19, score >= 8 ? 87 : score >= 5 ? 15 : 60);
  doc.roundedRect(PAGE_WIDTH - MARGIN - 92, 80, 92, 34, 8, 8, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(`${score.toFixed(1)} / 10`, PAGE_WIDTH - MARGIN - 46, 102, { align: "center" });

  y = 154;
  paragraph(`Scanned ${result.finalUrl}`, { size: 9, color: MUTED });
  paragraph(
    `${formatDate(result.fetchedAt)} · initial response ${result.responseTimeMs}ms · ${
      result.categories.length
    } areas checked live`,
    { size: 9, color: MUTED }
  );
  paragraph(
    `${result.categories.reduce((sum, c) => sum + c.passed, 0)} checks passed · ${
      result.fixes.length
    } priority fix${result.fixes.length === 1 ? "" : "es"}`,
    { size: 9, color: MUTED }
  );

  // ---------- category table ----------
  rule(12, 8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text("Category scores", MARGIN, y + 13);
  y += 24;

  const columns = { category: MARGIN, score: MARGIN + 300, checks: MARGIN + 370 };
  ensure(24);
  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN, y, CONTENT_WIDTH, 22, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("CATEGORY", columns.category + 8, y + 14);
  doc.text("SCORE", columns.score, y + 14);
  doc.text("CHECKS", columns.checks, y + 14);
  y += 22;

  for (const category of result.categories) {
    const detail = categorySummary(category);
    const title = clean(category.title);
    const titleLines = doc.splitTextToSize(title, 270) as string[];
    const rowHeight = Math.max(22, titleLines.length * 12 + 8);
    ensure(rowHeight);

    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, y + rowHeight, PAGE_WIDTH - MARGIN, y + rowHeight);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    titleLines.forEach((line, index) => doc.text(line, columns.category + 8, y + 15 + index * 12));

    doc.setFont("helvetica", "bold");
    doc.setTextColor(
      ...(category.score < 0 ? MUTED : category.score >= 8 ? GREEN : category.score >= 5 ? AMBER_DARK : RED)
    );
    doc.text(category.score < 0 ? "-" : category.score.toFixed(1), columns.score, y + 15);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    const checkText = `${category.passed}/${category.total} passed`;
    doc.text(checkText, columns.checks, y + 15);
    const warnMatch = detail.match(/(\d+) warning/);
    if (warnMatch) {
      doc.text(`${warnMatch[1]} warning${warnMatch[1] === "1" ? "" : "s"}`, columns.checks, y + 25);
    }

    y += rowHeight;
  }

  // ---------- priority fixes ----------
  rule(16, 8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text("Priority fixes", MARGIN, y + 13);
  y += 24;

  if (result.fixes.length === 0) {
    paragraph("No high-priority issues were found in this scan.", { size: 9.5, color: MUTED });
  }

  for (const fix of result.fixes) {
    ensure(70);
    doc.setFillColor(255, 251, 235);
    const startY = y;
    y += 10;
    doc.setFillColor(...AMBER);
    doc.rect(MARGIN, startY, 3, 24, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text(clean(fix.title), MARGIN + 12, startY + 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...AMBER_DARK);
    doc.text(clean(fix.categoryLabel.toUpperCase()), MARGIN + 12, startY + 23);
    y = startY + 32;
    paragraph(`Evidence: ${fix.evidence}`, { size: 9, color: MUTED, x: MARGIN + 12, width: CONTENT_WIDTH - 12 });
    paragraph(`Fix: ${fix.recommendation}`, { size: 9, color: INK, x: MARGIN + 12, width: CONTENT_WIDTH - 12 });
    if (fix.diff) {
      const diffLines = doc.splitTextToSize(clean(fix.diff), CONTENT_WIDTH - 28) as string[];
      const boxHeight = diffLines.length * 11 + 14;
      ensure(boxHeight + 6);
      doc.setFillColor(15, 20, 30);
      doc.roundedRect(MARGIN + 12, y, CONTENT_WIDTH - 12, boxHeight, 4, 4, "F");
      doc.setFont("courier", "normal");
      doc.setFontSize(8);
      doc.setTextColor(212, 220, 233);
      diffLines.forEach((line, index) => {
        doc.text(line, MARGIN + 22, y + 15 + index * 11);
      });
      y += boxHeight + 6;
    }
    y += 6;
  }

  // ---------- full audit ----------
  newPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text("Full audit", MARGIN, y + 13);
  y += 24;

  for (const category of result.categories) {
    ensure(50);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...INK);
    doc.text(clean(category.title), MARGIN, y + 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(`  ${categorySummary(category)}`, MARGIN, y + 23);
    y += 30;
    paragraph(category.description, { size: 8.5, color: MUTED });

    for (const item of category.items) {
      ensure(30);
      doc.setFont("courier", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(...statusColor(item.status));
      doc.text(STATUS_LABEL[item.status], MARGIN, y + 9);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...INK);
      const labelLines = doc.splitTextToSize(clean(item.label), CONTENT_WIDTH - 66) as string[];
      labelLines.forEach((line, index) => doc.text(line, MARGIN + 44, y + 9 + index * 12));
      y += labelLines.length * 12;

      paragraph(item.detail, { size: 8.5, color: MUTED, x: MARGIN + 44, width: CONTENT_WIDTH - 66 });
      y += 4;
    }
    rule(6, 8);
  }

  // ---------- footer ----------
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, PAGE_HEIGHT - 38, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(clean(`Vexora · ${result.hostname} · ${formatDate(result.fetchedAt)}`), MARGIN, PAGE_HEIGHT - 24);
    doc.text(`Page ${page} of ${pages}`, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 24, { align: "right" });
  }

  doc.save(reportFileName(result, "pdf"));
}
