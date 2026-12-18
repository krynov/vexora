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
  ready(callback: () => void): void;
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
      // `ready` waits for the challenge runtime inside the iframe.
      if (typeof api.ready === "function") api.ready(() => resolve(api));
      else resolve(api);
    };

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", finish, { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Turnstile failed to load.")),
        { once: true }
      );
      // The script tag may have finished before this effect ran.
      if (readApi()) finish();
      return;
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", finish, { once: true });
    script.addEventListener(
      "error",
      () => reject(new Error("Turnstile failed to load.")),
      { once: true }
    );
    document.head.appendChild(script);
  });

  // A failed load should not poison later attempts (for example after the
  // network comes back).
  void pending.catch(() => {
    pending = null;
  });

  return pending;
}
