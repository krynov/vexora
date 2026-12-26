"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  ScrollText,
  Search,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { CommandPalette } from "@/components/admin/command-palette";

export type AdminSection = "overview" | "tickets" | "plans" | "audit";

const NAV_ITEMS: readonly {
  id: AdminSection;
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", href: "/admin", label: "Overview", icon: LayoutDashboard },
  { id: "tickets", href: "/admin/tickets", label: "Tickets", icon: Ticket },
  { id: "plans", href: "/admin/plans", label: "Plans", icon: CreditCard },
  { id: "audit", href: "/admin/audit", label: "Audit Logs", icon: ScrollText },
];

type AuthState =
  | { phase: "checking" }
  | { phase: "locked"; message?: string }
  | { phase: "unlocked" };

interface AdminSessionValue {
  /** Drop the session immediately and expire the cookie. */
  lock: (message?: string) => void;
}

const AdminSessionContext = createContext<AdminSessionValue | null>(null);

export function useAdminSession(): AdminSessionValue {
  const value = useContext(AdminSessionContext);
  if (!value) {
    throw new Error("useAdminSession must be used inside AdminShell.");
  }
  return value;
}

async function fetchSession(): Promise<{ authenticated: boolean; message?: string }> {
  try {
    const response = await fetch("/api/admin/session", {
      cache: "no-store",
      credentials: "same-origin",
    });
    const payload = (await response.json().catch(() => ({}))) as {
      authenticated?: unknown;
      error?: unknown;
    };

    if (!response.ok) {
      return {
        authenticated: false,
        message:
          typeof payload.error === "string" && payload.error
            ? payload.error
            : "Admin access isn't configured on this deployment.",
      };
    }
    return { authenticated: payload.authenticated === true };
  } catch {
    return {
      authenticated: false,
      message: "Couldn't reach the admin service. Check your connection and try again.",
    };
  }
}

async function unlockAdmin(
  key: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await fetch("/api/admin/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ key }),
    });
    const payload = (await response.json().catch(() => ({}))) as { error?: unknown };

    if (response.ok) return { ok: true };
    if (response.status === 401) {
      return {
        ok: false,
        message: "That admin key wasn't accepted. Check ADMIN_API_KEY and try again.",
      };
    }
    return {
      ok: false,
      message:
        typeof payload.error === "string" && payload.error
          ? payload.error
          : "Couldn't unlock the admin panel. Try again.",
    };
  } catch {
    return {
      ok: false,
      message: "Couldn't reach the admin service. Check your connection and try again.",
    };
  }
}

async function clearAdminSession(): Promise<void> {
  try {
    await fetch("/api/admin/session", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    // Even if the request fails, the panel stays locked locally; the cookie
    // expires on its own shortly.
  }
}

/**
 * Shared chrome, unlock gate and session context for every `/admin` page.
 *
 * Unlocking exchanges the entered ADMIN_API_KEY for a short-lived signed
 * HttpOnly cookie. The key itself is never written to sessionStorage,
 * localStorage or the client bundle.
 */
export function AdminShell({
  active,
  children,
}: {
  active: AdminSection;
  children: ReactNode;
}) {
  const [auth, setAuth] = useState<AuthState>({ phase: "checking" });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let activeRequest = true;
    void (async () => {
      const result = await fetchSession();
      if (!activeRequest) return;
      if (result.authenticated) {
        setAuth({ phase: "unlocked" });
      } else {
        setAuth({
          phase: "locked",
          ...(result.message ? { message: result.message } : {}),
        });
      }
    })();

    return () => {
      activeRequest = false;
    };
  }, []);

  // Ctrl/Cmd+K toggles the quick-jump palette once the panel is unlocked.
  useEffect(() => {
    if (auth.phase !== "unlocked") return;

    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [auth.phase]);

  const lock = useCallback((message?: string) => {
    setPaletteOpen(false);
    setAuth({ phase: "locked", ...(message ? { message } : {}) });
    setKeyInput("");
    setShowKey(false);
    setUnlocking(false);
    setAuthError("");
    void clearAdminSession();
  }, []);

  const sessionValue = useMemo<AdminSessionValue>(() => ({ lock }), [lock]);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = keyInput.trim();
    if (!key) {
      setAuthError("Enter your ADMIN_API_KEY to continue.");
      return;
    }

    setUnlocking(true);
    setAuthError("");
    const result = await unlockAdmin(key);
    setUnlocking(false);

    if (!result.ok) {
      setAuthError(result.message);
      return;
    }

    setKeyInput("");
    setShowKey(false);
    setAuth({ phase: "unlocked" });
  }

  return (
    <AdminSessionContext.Provider value={sessionValue}>
      <div className="min-h-screen bg-[#07090e] text-slate-100">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07090e]/92 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <Logo />
              <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300">
                Admin
              </span>
            </div>

            {auth.phase === "unlocked" ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  aria-label="Open command palette"
                  aria-keyshortcuts="Control+K Meta+K"
                  className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white"
                >
                  <Search size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Jump to…</span>
                  <kbd className="hidden rounded border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 md:inline">
                    Ctrl/⌘ K
                  </kbd>
                </button>
                <Link
                  href="/"
                  className="hidden rounded-md px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white sm:inline-flex"
                >
                  View site
                </Link>
                <button
                  type="button"
                  onClick={() => lock()}
                  className="ux-press inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
                >
                  <Lock size={14} aria-hidden="true" />
                  Lock
                </button>
              </div>
            ) : (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                Back to site
              </Link>
            )}
          </div>

          {auth.phase === "unlocked" && (
            <div className="border-t border-white/[0.06]">
              <nav
                aria-label="Admin sections"
                className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8"
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.id === active;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        isActive
                          ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                          : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-white"
                      }`}
                    >
                      <Icon size={14} aria-hidden="true" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}
        </header>

        <main
          id="main-content"
          className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8"
        >
          {auth.phase === "checking" && (
            <div
              role="status"
              className="mx-auto mt-16 flex max-w-md items-center justify-center gap-2.5 rounded-2xl border border-white/10 bg-zinc-900/70 px-5 py-4 text-sm text-slate-300 backdrop-blur-xl"
            >
              <Loader2
                size={16}
                className="animate-spin text-amber-400"
                aria-hidden="true"
              />
              Checking admin session…
            </div>
          )}

          {auth.phase === "locked" && (
            <div className="mx-auto max-w-md">
              <div className="ux-enter rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-8">
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/25 bg-amber-400/10">
                  <KeyRound size={20} className="text-amber-400" aria-hidden="true" />
                </span>
                <h1 className="mt-4 text-xl font-bold tracking-tight text-white">
                  Admin panel access
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Enter the{" "}
                  <code className="font-mono text-xs text-slate-300">ADMIN_API_KEY</code>{" "}
                  configured for this deployment to open tickets, plan assignments and
                  audit logs. The key is checked by the server before anything is shown.
                </p>

                {auth.message && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-amber-200"
                  >
                    <AlertCircle
                      size={14}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    {auth.message}
                  </div>
                )}

                <form onSubmit={handleUnlock} noValidate className="mt-5 space-y-3">
                  <label
                    htmlFor="admin-api-key"
                    className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400"
                  >
                    Admin API key
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={15}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      id="admin-api-key"
                      name="admin-api-key"
                      type={showKey ? "text" : "password"}
                      value={keyInput}
                      onChange={(event) => {
                        setKeyInput(event.target.value);
                        setAuthError("");
                      }}
                      placeholder="Paste ADMIN_API_KEY"
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-2.5 pl-9 pr-11 text-sm text-white placeholder:text-slate-600 outline-none transition-colors focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((value) => !value)}
                      aria-label={showKey ? "Hide admin key" : "Show admin key"}
                      aria-pressed={showKey}
                      className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center justify-center rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                    >
                      {showKey ? (
                        <EyeOff size={15} aria-hidden="true" />
                      ) : (
                        <Eye size={15} aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {authError && (
                    <p
                      role="alert"
                      className="flex items-start gap-1.5 text-xs leading-relaxed text-rose-300"
                    >
                      <AlertCircle
                        size={13}
                        className="mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={unlocking}
                    className="ux-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {unlocking ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck size={15} aria-hidden="true" />
                    )}
                    {unlocking ? "Checking key…" : "Unlock admin panel"}
                  </button>
                </form>

                <p className="mt-5 flex items-start gap-2 border-t border-white/[0.06] pt-4 text-[11px] leading-relaxed text-slate-500">
                  <Lock size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                  The key is exchanged for a short-lived HttpOnly session cookie and is
                  never stored in browser storage or included in the client bundle.
                  Choose Lock or close the session to clear it.
                </p>
              </div>
            </div>
          )}

          {auth.phase === "unlocked" && <div className="ux-enter">{children}</div>}
        </main>

        {auth.phase === "unlocked" && paletteOpen && (
          <CommandPalette onClose={() => setPaletteOpen(false)} />
        )}
      </div>
    </AdminSessionContext.Provider>
  );
}
