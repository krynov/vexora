import type { App } from "firebase-admin/app";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";

/**
 * Server-side Firebase Admin access.
 *
 * The browser SDK can only touch data that Firestore rules explicitly allow.
 * The dashboard, audit history and API keys all need server-side writes (or
 * key verification), so they go through the Admin SDK, which bypasses rules.
 *
 * The SDK itself is imported lazily: a route that never touches history or keys
 * (for example a plain audit call) should not pay the cold-start cost, and the
 * app must keep working when no service account is present.
 *
 * Two env formats are supported:
 *   - FIREBASE_SERVICE_ACCOUNT_JSON  (the whole JSON on one line)
 *   - FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
 */

interface ServiceAccountShape {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function normalisePrivateKey(value: string): string {
  // Vercel stores newlines escaped; turn \n back into real newlines.
  return value.includes("\\n") ? value.replace(/\\n/g, "\n") : value;
}

function readServiceAccount(): ServiceAccountShape | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        typeof parsed.project_id === "string" &&
        typeof parsed.client_email === "string" &&
        typeof parsed.private_key === "string"
      ) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: normalisePrivateKey(parsed.private_key),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (!projectId || !clientEmail || !privateKey) return null;

  return {
    projectId,
    clientEmail,
    privateKey: normalisePrivateKey(privateKey),
  };
}

/** True when server credentials are present (cheap, no SDK import). */
export function isAdminConfigured(): boolean {
  return readServiceAccount() !== null;
}

let appPromise: Promise<App | null> | null = null;

async function initialiseApp(): Promise<App | null> {
  const serviceAccount = readServiceAccount();
  if (!serviceAccount) return null;

  try {
    const { cert, getApps, initializeApp } = await import("firebase-admin/app");
    const existing = getApps().find((app) => app.name === "vexora-admin");
    return (
      existing ??
      initializeApp({ credential: cert(serviceAccount) }, "vexora-admin")
    );
  } catch {
    // Malformed credentials shouldn't take the whole endpoint down; callers
    // treat a null handle as "not configured".
    return null;
  }
}

function getAdminApp(): Promise<App | null> {
  appPromise ??= initialiseApp();
  return appPromise;
}

let dbPromise: Promise<Firestore | null> | null = null;

/** Returns a Firestore instance, or null when the Admin SDK isn't configured. */
export function getAdminDb(): Promise<Firestore | null> {
  dbPromise ??= (async () => {
    const app = await getAdminApp();
    if (!app) return null;
    try {
      const { getFirestore } = await import("firebase-admin/firestore");
      return getFirestore(app);
    } catch {
      return null;
    }
  })();
  return dbPromise;
}

let authPromise: Promise<Auth | null> | null = null;

/**
 * Returns the Firebase Auth admin client, or null when the Admin SDK isn't
 * configured. Used for email -> uid lookups in the admin panel.
 */
export function getAdminAuth(): Promise<Auth | null> {
  authPromise ??= (async () => {
    const app = await getAdminApp();
    if (!app) return null;
    try {
      const { getAuth } = await import("firebase-admin/auth");
      return getAuth(app);
    } catch {
      return null;
    }
  })();
  return authPromise;
}
