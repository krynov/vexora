"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, Search, X } from "lucide-react";
import {
  ADMIN_COMMANDS,
  filterAdminCommands,
  moveCommandSelection,
} from "@/lib/admin/command-palette";

/**
 * Ctrl/Cmd+K quick-jump palette rendered inside the unlocked `AdminShell`.
 *
 * Mounted only while open, so every opening starts with an empty query and
 * the first result highlighted. Arrow keys move the selection, Enter follows
 * it and Escape closes the dialog.
 */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const results = useMemo(
    () => filterAdminCommands(query, ADMIN_COMMANDS),
    [query]
  );
  const safeIndex =
    results.length > 0 ? Math.min(Math.max(activeIndex, 0), results.length - 1) : -1;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (safeIndex < 0) return;
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-command-index="${safeIndex}"]`
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  function go(href: string) {
    onClose();
    router.push(href);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        moveCommandSelection(
          results.length > 0 ? Math.min(Math.max(index, 0), results.length - 1) : -1,
          1,
          results.length
        )
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        moveCommandSelection(
          results.length > 0 ? Math.min(Math.max(index, 0), results.length - 1) : -1,
          -1,
          results.length
        )
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const command = results[safeIndex];
      if (command) go(command.href);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] sm:pt-[16vh]">
      <button
        type="button"
        aria-label="Close command palette"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="ux-enter relative w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/95 shadow-2xl shadow-black/60"
      >
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
          <Search size={16} className="shrink-0 text-amber-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="admin-command-list"
            aria-autocomplete="list"
            aria-activedescendant={
              safeIndex >= 0 ? `admin-command-${safeIndex}` : undefined
            }
            aria-label="Jump to a page"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Jump to Overview, Tickets, Plans, Audit, Pricing…"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <ul
          ref={listRef}
          id="admin-command-list"
          role="listbox"
          aria-label="Admin pages"
          className="max-h-[min(60vh,22rem)] overflow-y-auto p-2"
        >
          {results.length === 0 ? (
            <li className="px-3 py-8 text-center text-xs text-slate-400">
              No pages match{" "}
              <span className="font-medium text-slate-200">“{query.trim()}”</span>.
              Try <span className="text-slate-300">plans</span>,{" "}
              <span className="text-slate-300">tickets</span> or{" "}
              <span className="text-slate-300">audit</span>.
            </li>
          ) : (
            results.map((command, index) => {
              const selected = index === safeIndex;
              return (
                <li
                  key={command.id}
                  id={`admin-command-${index}`}
                  role="option"
                  aria-selected={selected}
                  data-command-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    go(command.href);
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                    selected
                      ? "bg-amber-400/10 text-white"
                      : "text-slate-300 hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">
                        {command.label}
                      </span>
                      <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-500">
                        {command.group}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {command.description}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="hidden font-mono text-[10px] text-slate-500 sm:inline">
                      {command.href}
                    </span>
                    <ArrowRight
                      size={13}
                      aria-hidden="true"
                      className={selected ? "text-amber-300" : "text-slate-600"}
                    />
                  </span>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-2.5 text-[11px] text-slate-500">
          <span className="flex items-center gap-2">
            <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              ↑
            </kbd>
            <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              ↓
            </kbd>
            to navigate
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft size={11} aria-hidden="true" />
              to open
            </span>
          </span>
          <span>
            <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              Esc
            </kbd>{" "}
            to close
          </span>
        </div>
      </div>
    </div>
  );
}
