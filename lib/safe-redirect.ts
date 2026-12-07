/**
 * Only allow same-origin relative paths as post-auth redirect targets.
 * Prevents an open redirect via ?next=https://evil.example.
 */
export function safeNextPath(next: string | null, fallback = "/"): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\")) return fallback;
  return next;
}
