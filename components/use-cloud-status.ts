"use client";

import { useSyncExternalStore } from "react";
import {
  getCloudStatus,
  getServerCloudStatus,
  subscribeCloudStatus,
  type CloudStatus,
} from "@/lib/report/cloud";

/** Current best-effort Firestore mirror state for the signed-in account. */
export function useCloudStatus(): CloudStatus {
  return useSyncExternalStore(
    subscribeCloudStatus,
    getCloudStatus,
    getServerCloudStatus
  );
}
