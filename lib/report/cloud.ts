import { isFirebaseConfigured } from "@/lib/auth/provider";
import {
  isSavedReport,
  listSavedReports,
  replaceSavedReports,
  type SavedReport,
} from "@/lib/report/store";

// Cloud mirror for saved reports. Every function is best-effort: if Firestore
// has not been enabled for the project, or the device is offline, the browser
// copy keeps working and nothing throws into the UI.

const MAX_REPORTS = 25;
const OWNER_KEY = "vexora_reports_owner";
const STATUS_KEY = "vexora_cloud_status";
const STATUS_EVENT = "vexora:cloud-status";

export type CloudStatus = "unknown" | "synced" | "unavailable";

export function getCloudStatus(): CloudStatus {
  if (typeof window === "undefined") return "unknown";
  try {
    const value = window.localStorage.getItem(STATUS_KEY);
    return value === "synced" || value === "unavailable" ? value : "unknown";
  } catch {
    return "unknown";
  }
}

export function getServerCloudStatus(): CloudStatus {
  return "unknown";
}

export function subscribeCloudStatus(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(STATUS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STATUS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function setCloudStatus(status: CloudStatus): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATUS_KEY, status);
    window.dispatchEvent(new Event(STATUS_EVENT));
  } catch {
    // Status is a UI hint; failing to store it is harmless.
  }
}

// Firestore retries a request while the backend is unreachable. Without a cap,
// a single write can keep the UI on "Deleting…" for a minute. Cloud calls are
// best-effort, so give each one a short budget and fall back to local data.
const CLOUD_TIMEOUT_MS = 6000;

function withTimeout<T>(operation: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error("cloud-timeout")),
      CLOUD_TIMEOUT_MS
    );
    operation.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        globalThis.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function localCacheBelongsTo(uid: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const owner = window.localStorage.getItem(OWNER_KEY);
    return !owner || owner === uid;
  } catch {
    return false;
  }
}

function rememberOwner(uid: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OWNER_KEY, uid);
  } catch {
    // Cache ownership is best-effort.
  }
}

/** Forget which account owns the browser cache (used on sign-out). */
export function resetReportOwner(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OWNER_KEY);
    window.localStorage.removeItem(STATUS_KEY);
    window.dispatchEvent(new Event(STATUS_EVENT));
  } catch {
    // Nothing else to clear.
  }
}

async function context() {
  if (!isFirebaseConfigured() || typeof window === "undefined") return null;
  try {
    const [{ auth, db }, fs] = await Promise.all([
      import("@/lib/firebase"),
      import("firebase/firestore"),
    ]);
    const user = auth.currentUser;
    if (!user) return null;
    return { uid: user.uid, db, fs };
  } catch {
    return null;
  }
}

function reportKey(report: SavedReport): string {
  return `${report.result.finalUrl}|${report.result.fetchedAt}`;
}

function byNewest(a: SavedReport, b: SavedReport): number {
  return b.savedAt.localeCompare(a.savedAt);
}

export async function listCloudReports(): Promise<SavedReport[]> {
  const ctx = await context();
  if (!ctx) return [];
  const snapshot = await withTimeout(
    ctx.fs.getDocs(ctx.fs.collection(ctx.db, "users", ctx.uid, "reports"))
  );
  return snapshot.docs
    .map((entry) => entry.data())
    .filter(isSavedReport)
    .sort(byNewest)
    .slice(0, MAX_REPORTS);
}

export async function saveReportToCloud(report: SavedReport): Promise<boolean> {
  const ctx = await context();
  if (!ctx) return false;
  try {
    await withTimeout(
      ctx.fs.setDoc(ctx.fs.doc(ctx.db, "users", ctx.uid, "reports", report.id), report)
    );
    setCloudStatus("synced");
    return true;
  } catch {
    setCloudStatus("unavailable");
    return false;
  }
}

export async function removeReportFromCloud(id: string): Promise<boolean> {
  const ctx = await context();
  if (!ctx) return false;
  try {
    await withTimeout(
      ctx.fs.deleteDoc(ctx.fs.doc(ctx.db, "users", ctx.uid, "reports", id))
    );
    setCloudStatus("synced");
    return true;
  } catch {
    setCloudStatus("unavailable");
    return false;
  }
}

export async function clearReportsFromCloud(): Promise<boolean> {
  const ctx = await context();
  if (!ctx) return false;
  try {
    const snapshot = await withTimeout(
      ctx.fs.getDocs(ctx.fs.collection(ctx.db, "users", ctx.uid, "reports"))
    );
    if (snapshot.empty) return true;
    const batch = ctx.fs.writeBatch(ctx.db);
    for (const entry of snapshot.docs) batch.delete(entry.ref);
    await withTimeout(batch.commit());
    setCloudStatus("synced");
    return true;
  } catch {
    setCloudStatus("unavailable");
    return false;
  }
}

/**
 * Merge the browser cache with the account's cloud reports so a signed-in user
 * sees the same list on every device. Local wins ties, keeps deep links on this
 * device working, and the newest 25 reports are kept on both sides.
 */
export async function syncReportsForUser(): Promise<boolean> {
  const ctx = await context();
  if (!ctx) return false;
  try {
    const remote = await listCloudReports();
    const local = localCacheBelongsTo(ctx.uid) ? listSavedReports() : [];

    const mergedByKey = new Map<string, SavedReport>();
    for (const report of remote) mergedByKey.set(reportKey(report), report);
    for (const report of local) {
      const existing = mergedByKey.get(reportKey(report));
      if (!existing || report.savedAt >= existing.savedAt) {
        mergedByKey.set(reportKey(report), report);
      }
    }

    const merged = [...mergedByKey.values()].sort(byNewest).slice(0, MAX_REPORTS);
    replaceSavedReports(merged);
    rememberOwner(ctx.uid);

    const remoteIds = new Set(remote.map((report) => report.id));
    const keepIds = new Set(merged.map((report) => report.id));

    for (const report of merged) {
      if (!remoteIds.has(report.id)) {
        await withTimeout(
          ctx.fs.setDoc(ctx.fs.doc(ctx.db, "users", ctx.uid, "reports", report.id), report)
        );
      }
    }
    for (const report of remote) {
      if (!keepIds.has(report.id)) {
        await withTimeout(
          ctx.fs.deleteDoc(ctx.fs.doc(ctx.db, "users", ctx.uid, "reports", report.id))
        );
      }
    }
    setCloudStatus("synced");
    return true;
  } catch {
    setCloudStatus("unavailable");
    return false;
  }
}
