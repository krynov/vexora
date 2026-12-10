import type { AuditResult } from "@/lib/audit/types";

// Reports live in this browser for instant, offline-friendly access. When a
// Firebase account is signed in they are also mirrored to Firestore, so the
// same list appears on another device after sign-in.

const STORAGE_KEY = "vexora_saved_reports";
export const REPORTS_EVENT = "vexora:saved-reports";
const MAX_REPORTS = 25;

export interface SavedReport {
  id: string;
  savedAt: string;
  result: AuditResult;
}

export function isSavedReport(value: unknown): value is SavedReport {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SavedReport>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.savedAt === "string" &&
    Boolean(candidate.result) &&
    typeof candidate.result?.hostname === "string"
  );
}

function readRaw(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

// useSyncExternalStore requires a stable snapshot, so we parse each distinct
// raw string once and reuse the array until storage actually changes.
let cachedRaw: string | null = null;
let cachedReports: SavedReport[] = [];

export function listSavedReportsFrom(raw: string): SavedReport[] {
  if (raw === cachedRaw) return cachedReports;
  cachedRaw = raw;
  if (!raw) {
    cachedReports = [];
    return cachedReports;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    cachedReports = Array.isArray(parsed)
      ? parsed.filter(isSavedReport).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      : [];
  } catch {
    cachedReports = [];
  }
  return cachedReports;
}

/** Subscribe to local report changes (this tab or another tab). */
export function subscribeSavedReports(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(REPORTS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(REPORTS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Raw local-storage snapshot for useSyncExternalStore. */
export function getSavedReportsSnapshot(): string {
  return readRaw();
}

/** Server/hydration snapshot: no local storage is readable there. */
export function getServerSavedReportsSnapshot(): string {
  return "";
}

export function listSavedReports(): SavedReport[] {
  return listSavedReportsFrom(readRaw());
}

export function getSavedReport(id: string): SavedReport | null {
  return listSavedReports().find((report) => report.id === id) ?? null;
}

function write(reports: SavedReport[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reports.slice(0, MAX_REPORTS)));
    window.dispatchEvent(new Event(REPORTS_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function saveReport(result: AuditResult): SavedReport | null {
  if (typeof window === "undefined") return null;
  const existing = listSavedReports().find(
    (report) => report.result.finalUrl === result.finalUrl && report.result.fetchedAt === result.fetchedAt
  );
  if (existing) return existing;

  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const report: SavedReport = {
    id,
    savedAt: new Date().toISOString(),
    result,
  };

  return write([report, ...listSavedReports()]) ? report : null;
}

export function removeSavedReport(id: string): void {
  write(listSavedReports().filter((report) => report.id !== id));
}

export function clearSavedReports(): void {
  write([]);
}

/** Replace the browser cache with a merged list (used after cloud sync). */
export function replaceSavedReports(reports: SavedReport[]): void {
  write(reports);
}
