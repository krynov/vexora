"use client";

import { useEffect, useRef } from "react";
import {
  isTurnstileEnabled,
  loadTurnstile,
  TURNSTILE_SITE_KEY,
} from "@/lib/bot/turnstile-client";

interface TurnstileWidgetProps {
  /** Matches the action checked server-side; keeps tokens form-specific. */
  action: "audit" | "battle";
  onToken: (token: string) => void;
  onError?: (message: string) => void;
  onExpire?: () => void;
  /** Bump to clear the current token and run the challenge again. */
  resetKey?: number;
  className?: string;
}

/**
 * Cloudflare Turnstile in explicit mode. `interaction-only` keeps the widget
 * invisible for ordinary visitors; Cloudflare shows a challenge only when it
 * wants one. Rendering the component is enough to start verification.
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
  const widgetIdRef = useRef<string | null>(null);
  const callbacks = useRef({ onToken, onError, onExpire });

  // Keep the latest callbacks without re-rendering the widget on every parent
  // state change.
  useEffect(() => {
    callbacks.current = { onToken, onError, onExpire };
  }, [onToken, onError, onExpire]);

  useEffect(() => {
    if (!isTurnstileEnabled()) return;

    let cancelled = false;

    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;

        const widgetId = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "dark",
          appearance: "interaction-only",
          execution: "execute",
          "response-field": false,
          callback: (token) => callbacks.current.onToken(token),
          "error-callback": () =>
            callbacks.current.onError?.(
              "Browser verification couldn't run. Check your connection and retry."
            ),
          "expired-callback": () => callbacks.current.onExpire?.(),
        });

        widgetIdRef.current = widgetId;
        api.execute(widgetId);
      })
      .catch(() => {
        if (!cancelled) {
          callbacks.current.onError?.(
            "Browser verification couldn't load. Check your connection and retry."
          );
        }
      });

    return () => {
      cancelled = true;
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      if (widgetId && typeof window !== "undefined" && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [action]);

  useEffect(() => {
    if (resetKey === 0) return;
    const widgetId = widgetIdRef.current;
    if (!widgetId || typeof window === "undefined" || !window.turnstile) return;
    window.turnstile.reset(widgetId);
    window.turnstile.execute(widgetId);
  }, [resetKey]);

  if (!isTurnstileEnabled()) return null;

  return (
    <div
      ref={containerRef}
      className={className}
      // The widget renders its own UI inside this container.
      aria-label="Bot verification"
    />
  );
}
