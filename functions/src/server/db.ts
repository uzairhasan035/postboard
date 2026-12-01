// Database access for the standalone Firebase deployment: Firebase
// Firestore via the Firebase Admin SDK, running in Cloud Functions
// (Node.js runtime — the Admin SDK's gRPC transport works here, unlike
// in the old Cloudflare Workers runtime, so this edition talks to
// Firestore the direct way again).
//
// Credentials come ONLY from environment variables — never from a file
// in this repo and never hard-coded:
//   FIREBASE_PROJECT_ID   — the PostBoard Firebase project id
//   FIREBASE_CLIENT_EMAIL — the service account's client_email
//   FIREBASE_PRIVATE_KEY  — the service account's private_key (the value
//                           from the downloaded key JSON; escaped "\n"
//                           newlines and real newlines are both handled)
// Create the service account in the Firebase console (Project settings →
// Service accounts → Generate new private key) for the PostBoard project
// (postboard-e3752) — do NOT reuse the Expenify Firebase project. The
// same initialised app also serves Firebase Storage (see storage.ts).
// See README.
import {
  cert,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import {
  Timestamp,
  getFirestore,
  type Firestore,
} from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { PostBoardEnv } from "./fb-env";

export { Timestamp };

export type Db = Firestore;

/** Converts a stored timestamp (Firestore Timestamp, Date, or ISO string) to a Date. */
export function toDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return (value as { toDate: () => Date }).toDate();
  if (
    typeof value === "object" &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Converts a stored timestamp to an ISO string for the client; null stays null. */
export function toIso(value: unknown): string | null {
  const d = toDate(value);
  return d ? d.toISOString() : null;
}

/** Converts a stored timestamp to an ISO string, falling back to the epoch for required fields. */
export function toIsoRequired(value: unknown): string {
  return toIso(value) ?? new Date(0).toISOString();
}

let cachedApp: App | null = null;
let cachedProject = "";

/**
 * Initialises (once) the Firebase Admin app from the FIREBASE_* env
 * vars and returns it. Throws a plain-words error when the credentials
 * are missing, so the API can show it instead of a stack trace.
 */
export function getAdminApp(env: PostBoardEnv): App {
  const projectId = (env.FIREBASE_PROJECT_ID ?? "").trim();
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const privateKey = (env.FIREBASE_PRIVATE_KEY ?? "").trim();
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in the Functions environment (functions/.env.postboard-e3752 or the GitHub repo secrets — see README).",
    );
  }
  if (cachedApp && cachedProject === projectId) return cachedApp;
  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    cachedProject = projectId;
    return existing;
  }
  const storageBucket =
    (env.FIREBASE_STORAGE_BUCKET ?? "").trim() ||
    `${projectId}.appspot.com`;
  cachedApp = initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\n/g, "\n"),
    }),
    storageBucket,
  });
  cachedProject = projectId;
  return cachedApp;
}

export function getDb(env: PostBoardEnv): Firestore {
  return getFirestore(getAdminApp(env));
}

/** The default Firebase Storage bucket for this app (uploads live here). */
export function getBucket(env: PostBoardEnv) {
  return getStorage(getAdminApp(env)).bucket();
}

/**
 * Allocates the next integer id for a collection. The app's data model
 * (and the client) uses integer ids exactly like the original, so
 * Firestore document ids are the string form of these integers and each
 * document also carries its integer `id` field. A `_counters` document
 * per collection holds the last issued id; allocation runs in a
 * transaction so concurrent calls never hand out the same id twice.
 */
export async function nextId(db: Db, counter: string): Promise<number> {
  const ref = db.collection("_counters").doc(counter);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { value?: unknown } | undefined;
    const current = snap.exists ? Number(data?.value ?? 0) || 0 : 0;
    const next = current + 1;
    tx.set(ref, { value: next }, { merge: true });
    return next;
  });
}

/** Reads one document by its integer id; returns its data or null. */
export async function getDocById<T>(
  db: Db,
  collection: string,
  id: number,
): Promise<T | null> {
  const snap = await db.collection(collection).doc(String(id)).get();
  return snap.exists ? (snap.data() as T) : null;
}
