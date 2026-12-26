/**
 * Quick-jump command palette entries for the unified admin panel.
 *
 * Pure and client-safe so filtering and keyboard selection can be unit-tested
 * without rendering the palette component.
 */

export type AdminCommandGroup = "Admin" | "Site";

export interface AdminCommand {
  id: string;
  label: string;
  description: string;
  href: string;
  group: AdminCommandGroup;
  keywords: readonly string[];
}

export const ADMIN_COMMANDS: readonly AdminCommand[] = [
  {
    id: "admin-overview",
    label: "Admin overview",
    description: "Health strip, quick links and latest plan activity",
    href: "/admin",
    group: "Admin",
    keywords: ["home", "dashboard", "overview", "admin", "health", "status"],
  },
  {
    id: "admin-tickets",
    label: "Tickets",
    description: "Triage contact tickets and activate plans",
    href: "/admin/tickets",
    group: "Admin",
    keywords: ["contact", "support", "inbox", "ticket", "tracking"],
  },
  {
    id: "admin-plans",
    label: "Plans",
    description: "Preview quota and assign or extend plans",
    href: "/admin/plans",
    group: "Admin",
    keywords: [
      "assign",
      "extend",
      "growth",
      "pro",
      "free",
      "preview",
      "quota",
      "plan",
      "revoke",
    ],
  },
  {
    id: "admin-audit",
    label: "Audit logs",
    description: "Filter and export planAuditLogs",
    href: "/admin/audit",
    group: "Admin",
    keywords: ["audit", "logs", "history", "csv", "export", "filter", "planAuditLogs"],
  },
  {
    id: "pricing",
    label: "Pricing",
    description: "Public plans and checkout links",
    href: "/pricing",
    group: "Site",
    keywords: ["price", "plans", "upgrade", "checkout", "site", "billing"],
  },
] as const;

/**
 * Filter commands by whitespace-separated tokens (all must match the label,
 * href, description, group or keywords). Exact/prefix label matches rank
 * first; original order breaks ties. An empty query returns every command.
 */
export function filterAdminCommands(
  query: string,
  commands: readonly AdminCommand[] = ADMIN_COMMANDS
): AdminCommand[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...commands];

  const first = tokens[0];
  const scored: Array<{ command: AdminCommand; score: number; index: number }> = [];

  commands.forEach((command, index) => {
    const label = command.label.toLowerCase();
    const href = command.href.toLowerCase();
    const haystack = [
      label,
      href,
      command.description.toLowerCase(),
      command.group.toLowerCase(),
      ...command.keywords.map((keyword) => keyword.toLowerCase()),
    ].join(" ");

    if (!tokens.every((token) => haystack.includes(token))) return;

    let score = 0;
    if (label === first) score += 100;
    else if (label.startsWith(first)) score += 60;
    else if (label.includes(first)) score += 30;
    if (href.replace(/^\//, "") === first) score += 80;
    if (command.keywords.some((keyword) => keyword.toLowerCase() === first)) {
      score += 20;
    }
    scored.push({ command, score, index });
  });

  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.command);
}

/** Move the highlighted option, wrapping around the list. -1 when empty. */
export function moveCommandSelection(
  current: number,
  delta: number,
  count: number
): number {
  if (count <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : count - 1;
  return (((current + delta) % count) + count) % count;
}
