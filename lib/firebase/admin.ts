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

async function initialise(): Promise<Firestore | null> {
  const serviceAccount = readServiceAccount();
  if (!serviceAccount) return null;

  try {
    const [{ cert, getApps, initializeApp }, { getFirestore }] = await Promise.all([
      import("firebase-admin/app"),
      import("firebase-admin/firestore"),
    ]);

    const existing = getApps().find((app) => app.name === "vexora-admin");
    const app =
      existing ??
      initializeApp({ credential: cert(serviceAccount) }, "vexora-admin");

    return getFirestore(app);
  } catch {
    // Malformed credentials shouldn't take the whole endpoint down; callers
    // treat a null handle as "not configured".
    return null;
  }
}

let dbPromise: Promise<Firestore | null> | null = null;

/** Returns a Firestore instance, or null when the Admin SDK isn't configured. */
export function getAdminDb(): Promise<Firestore | null> {
  dbPromise ??= initialise();
  return dbPromise;
}
