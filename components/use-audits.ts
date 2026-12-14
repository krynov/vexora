"use client";

import { useCallback, useEffect, useState } from "react";
import { isHistoryAvailable, listMyAudits } from "@/lib/audit/history-client";
import type { AuditSummary } from "@/lib/audit/history";

export interface AuditsState {
  loading: boolean;
  error: string;
  audits: AuditSummary[];
  reload: () => void;
}

interface LoadResult {
  key: string;
  error: string;
  audits: AuditSummary[];
}

/**
 * Load the signed-in person's audit history (newest first).
 *
 * The result is stamped with the request key and the loading flag is derived
 * from it, so the effect never sets state synchronously.
 */
export function useAudits(uid: string | null, limit = 50): AuditsState {
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<LoadResult | null>(null);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const key = uid ? `${uid}:${limit}:${tick}` : "";

  useEffect(() => {
    if (!uid || !isHistoryAvailable()) return;

    let active = true;
    void listMyAudits(uid, limit)
      .then((audits) => {
        if (active) setLoaded({ key, error: "", audits });
      })
      .catch(() => {
        if (!active) return;
        setLoaded({
          key,
          error:
            "Couldn't load your audit history. If this is a new Firebase project, make sure Firestore is created and the rules are published.",
          audits: [],
        });
      });

    return () => {
      active = false;
    };
  }, [uid, limit, key]);

  const available = isHistoryAvailable();
  const current = loaded && loaded.key === key ? loaded : null;

  return {
    loading: Boolean(uid) && available && current === null,
    error: uid && !available ? "History needs Firebase to be configured." : current?.error ?? "",
    audits: current?.audits ?? [],
    reload,
  };
}
