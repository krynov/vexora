export interface ScanStage {
  label: string;
  telemetry: string;
}

/**
 * Grounded stage labels for the in-flight scan console. These mirror the real
 * audit areas and never claim results before the API responds.
 */
export const SCAN_STAGES: readonly ScanStage[] = [
  { label: "DNS & routing", telemetry: "resolving DNS & routing records..." },
  { label: "TLS & certificate", telemetry: "inspecting TLS certificate chain..." },
  { label: "HTTP security headers", telemetry: "inspecting response headers..." },
  { label: "Metadata & audit rules", telemetry: "evaluating metadata & audit rules..." },
];

/** Short, stable label for a scan target pill (host + path, no protocol). */
export function scanTargetLabel(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "target";

  try {
    const normalised = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalised);
    const path =
      parsed.pathname && parsed.pathname !== "/"
        ? parsed.pathname.replace(/\/+$/, "")
        : "";
    return `${parsed.host}${path}`;
  } catch {
    return trimmed.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  }
}

/** Elapsed seconds formatted with a stable single decimal (`0.4s`, `1.2s`). */
export function formatScanElapsed(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return `${safe.toFixed(1)}s`;
}
