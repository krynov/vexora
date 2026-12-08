"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getSessionSnapshot,
  parseSession,
  subscribeSession,
  type SessionInfo,
} from "@/lib/auth/session";

// A real stored session is always a JSON string starting with "{", so this
// sentinel is safe to use while the server renders and before hydration.
const SERVER_SNAPSHOT = "__server__";

function getServerSnapshot(): string {
  return SERVER_SNAPSHOT;
}

export type SessionState =
  | { status: "loading"; session: null }
  | { status: "ready"; session: SessionInfo | null };

/**
 * Read the preview session reactively. Updates when the user signs in or out
 * in this tab, and when another tab changes the session.
 */
export function useSession(): SessionState {
  const raw = useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSnapshot);

  return useMemo<SessionState>(() => {
    if (raw === SERVER_SNAPSHOT) return { status: "loading", session: null };
    return { status: "ready", session: parseSession(raw) };
  }, [raw]);
}
