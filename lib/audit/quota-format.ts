/**
 * Pure formatting helpers shared by the server quota and the client countdown.
 *
 * Kept out of `quota.ts` so client components can format a wait without
 * pulling the Redis client into the browser bundle.
 */

export function formatQuotaWait(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3_600) {
    const hours = Math.ceil(safe / 3_600);
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  if (safe >= 60) {
    const minutes = Math.ceil(safe / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${safe} second${safe === 1 ? "" : "s"}`;
}

/** Compact live countdown: "23h 59m 12s", "4m 09s", "12s". */
export function formatQuotaCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  if (minutes > 0) return `${minutes}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}
