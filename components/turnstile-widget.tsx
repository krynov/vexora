"use client";

import { useEffect, useRef } from "react";
import {
  isTurnstileEnabled,
  loadTurnstile,
  TURNSTILE_SITE_KEY,
} from "@/lib/bot/turnstile-client";

interface TurnstileWidgetProps {
  /** Matches the action checked server-side; keeps tokens form-specific. */
  action: "audit" | "battle" | "contact";
  onToken: (token: string) => void;
  onError?: (message: string) => void;
  onExpire?: () => void;
  /** Bump to clear the current token and run the challenge again. */
  resetKey?: number;
  className?: string;
}

/**
 * Cloudflare Turnstile in explicit mode with the standard dark checkbox. The
 * widget is always visible so visitors can see and complete the check; after a
 * token is issued the parent UI shows its verified state.
 */
export function TurnstileWidget({
  action,
  onToken,
  onError,
  onExpire,
  resetKey = 0,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onToken, onError, onExpire });

  // Keep the latest callbacks without re-rendering the widget on every parent
  // state change.
  useEffect(() => {
    callbacks.current = { onToken, onError, onExpire };
  }, [onToken, onError, onExpire]);

  useEffect(() => {
    if (!isTurnstileEnabled()) return;

    let cancelled = false;
    let widgetId: string | null = null;

    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;

        widgetId = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "dark",
          appearance: "always",
          size: "normal",
          "response-field": false,
          callback: (token) => callbacks.current.onToken(token),
          "error-callback": () =>
            callbacks.current.onError?.(
              "Security check couldn't run. Check your connection and retry."
            ),
          "expired-callback": () => callbacks.current.onExpire?.(),
        });
      })
      .catch(() => {
        if (!cancelled) {
          callbacks.current.onError?.(
            "Security check couldn't load. Check your connection and retry."
          );
        }
      });

    return () => {
      cancelled = true;
      if (widgetId && typeof window !== "undefined" && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
    // A new resetKey tears down the widget and renders a fresh challenge,
    // including after a script-load failure.
  }, [action, resetKey]);

  if (!isTurnstileEnabled()) return null;

  return (
    <div
      ref={containerRef}
      className={className}
      // The widget renders its own UI inside this container.
      aria-label="Security check"
    />
  );
}
