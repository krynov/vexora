"use client";

// Browser-side half of the Turnstile integration. The widget only loads when a
// public site key is present, so local development and previews stay inert.

const SCRIPT_ID = "cf-turnstile-api";
const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const TURNSTILE_SITE_KEY = (
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""
).trim();

export function isTurnstileEnabled(): boolean {
  return TURNSTILE_SITE_KEY.length > 0;
}

export interface TurnstileRenderOptions {
  sitekey: string;
  action?: string;
  theme?: "auto" | "light" | "dark";
  size?: "normal" | "compact" | "flexible";
  appearance?: "always" | "execute" | "interaction-only";
  execution?: "render" | "execute";
  callback?: (token: string) => void;
  "error-callback"?: (code: string) => void;
  "expired-callback"?: () => void;
  "response-field"?: boolean;
}

interface TurnstileApi {
  render(container: HTMLElement | string, options: TurnstileRenderOptions): string;
  execute(widgetId: string): void;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
  getResponse(widgetId: string): string | undefined;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let pending: Promise<TurnstileApi> | null = null;

function readApi(): TurnstileApi | null {
  return typeof window === "undefined" ? null : window.turnstile ?? null;
}

/**
 * Load Cloudflare's api.js once per document. Concurrent callers share the same
 * promise so several widgets never inject duplicate scripts.
 */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile can only load in the browser."));
  }

  const alreadyLoaded = readApi();
  if (alreadyLoaded) return Promise.resolve(alreadyLoaded);
  if (pending) return pending;

  pending = new Promise<TurnstileApi>((resolve, reject) => {
    const finish = () => {
      const api = readApi();
      if (!api) {
        reject(new Error("Turnstile did not initialise."));
        return;
      }
      // Resolve from the script's own load event. Calling `turnstile.ready()`
      // on an async/defer script throws TurnstileError, and explicit rendering
      // does not need it.
      resolve(api);
    };
    const fail = () => reject(new Error("Turnstile failed to load."));

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      // The script tag may have finished before this effect ran.
      if (readApi()) {
        finish();
        return;
      }
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener("error", fail, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    // Keep api.js non-async: Turnstile rejects `turnstile.ready()` when the
    // script tag carries async/defer. We render explicitly after `onload`.
    script.async = false;
    script.onload = finish;
    script.onerror = () => {
      // Drop the failed tag so a retry can inject a fresh one.
      script.remove();
      fail();
    };
    document.head.appendChild(script);
  });

  // A failed load should not poison later attempts (for example after the
  // network comes back).
  void pending.catch(() => {
    pending = null;
  });

  return pending;
}
