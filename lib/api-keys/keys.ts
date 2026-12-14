import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { getAdminDb, isAdminConfigured } from "@/lib/firebase/admin";
import {
  generateApiKeyMaterial,
  hashSecret,
  parseApiKey,
  secretMatches,
} from "./crypto";

/**
 * Vexora developer API keys.
 *
 * Keys are shown to the person exactly once, at creation time. Only a SHA-256
 * hash is stored, so a leaked database cannot be used to call the API. The
 * public prefix (first characters of the secret) lets the dashboard show which
 * key is which without revealing the secret.
 *
 * Stored at `apiKeys/{keyId}` (top-level, admin-only). Client rules deny all
 * access, so keys can only be minted and checked on the server.
 */

export { hashSecret, parseApiKey, secretMatches, generateApiKeyMaterial };

export interface ApiKeyRecord {
  keyId: string;
  uid: string;
  email: string;
  hash: string;
  prefix: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

/** Safe metadata returned to the dashboard. Never includes the hash. */
export interface ApiKeyPublic {
  keyId: string;
  name: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export interface CreatedApiKey extends ApiKeyPublic {
  /** Full key. Returned once at creation and never stored in plaintext. */
  key: string;
}

export function toPublicKey(record: ApiKeyRecord): ApiKeyPublic {
  return {
    keyId: record.keyId,
    name: record.name,
    prefix: record.prefix,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
    revokedAt: record.revokedAt,
  };
}

export function isAdminAvailable(): boolean {
  return isAdminConfigured();
}

export async function createApiKey(
  uid: string,
  email: string,
  name: string
): Promise<CreatedApiKey | null> {
  const db = await getAdminDb();
  if (!db) return null;

  const { keyId, secret, key, prefix } = generateApiKeyMaterial();
  const record: ApiKeyRecord = {
    keyId,
    uid,
    email,
    hash: hashSecret(secret),
    prefix,
    name: name.trim().slice(0, 60) || "Default key",
    createdAt: Date.now(),
    lastUsedAt: null,
    revokedAt: null,
  };

  await db.collection("apiKeys").doc(keyId).set(record);
  return { ...toPublicKey(record), key };
}

export async function listApiKeys(uid: string): Promise<ApiKeyPublic[]> {
  const db = await getAdminDb();
  if (!db) return [];

  const snapshot = await db.collection("apiKeys").where("uid", "==", uid).get();
  return snapshot.docs
    .map((doc: QueryDocumentSnapshot) => toPublicKey(doc.data() as ApiKeyRecord))
    .sort((a: ApiKeyPublic, b: ApiKeyPublic) => b.createdAt - a.createdAt);
}

export async function revokeApiKey(uid: string, keyId: string): Promise<boolean> {
  const db = await getAdminDb();
  if (!db) return false;

  const ref = db.collection("apiKeys").doc(keyId);
  const doc = await ref.get();
  if (!doc.exists) return false;

  const record = doc.data() as ApiKeyRecord;
  if (record.uid !== uid) return false;
  if (record.revokedAt) return true;

  await ref.update({ revokedAt: Date.now() });
  return true;
}

export interface VerifiedApiKey {
  keyId: string;
  uid: string;
  email: string;
  name: string;
}

/** Resolve a raw `vx_live_…` key to its owner, or null if invalid/revoked. */
export async function verifyApiKey(raw: string): Promise<VerifiedApiKey | null> {
  const parsed = parseApiKey(raw);
  if (!parsed) return null;

  const db = await getAdminDb();
  if (!db) return null;

  const doc = await db.collection("apiKeys").doc(parsed.keyId).get();
  if (!doc.exists) return null;

  const record = doc.data() as ApiKeyRecord;
  if (record.revokedAt) return null;
  if (!secretMatches(parsed.secret, record.hash)) return null;

  // Best-effort usage timestamp; never block the request on it.
  void db
    .collection("apiKeys")
    .doc(parsed.keyId)
    .update({ lastUsedAt: Date.now() })
    .catch(() => {});

  return {
    keyId: record.keyId,
    uid: record.uid,
    email: record.email,
    name: record.name,
  };
}
