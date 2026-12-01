// Database access for the standalone deployment: Firebase Firestore via
// the Firebase Admin SDK (built for Vercel functions — no connection pool
// to manage).
//
// Credentials come ONLY from environment variables — never from a file in
// this repo and never hard-coded:
//   FIREBASE_PROJECT_ID   — the PostBoard Firebase project id
//   FIREBASE_CLIENT_EMAIL — the service account's client_email
//   FIREBASE_PRIVATE_KEY  — the service account's private_key (the value
//                           from the downloaded key JSON; paste it into
//                           Vercel as-is — escaped "\n" newlines and real
//                           newlines are both handled below)
// Create the service account in the Firebase console (Project settings →
// Service accounts → Generate new private key) for the PostBoard project
// — do NOT reuse the Expenify Firebase project. See README.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import {
  getFirestore,
  Timestamp,
  type Firestore,
} from "firebase-admin/firestore";

export type Db = Firestore;

let cached: Firestore | null = null;

export function getDb(): Firestore {
  if (cached) return cached;
  const projectId = (process.env.FIREBASE_PROJECT_ID ?? "").trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY ?? "").replace(
    /\\n/g,
    "\n",
  );
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in the Vercel project's Environment Variables (see README).",
    );
  }
  const app = getApps().length
    ? getApps()[0]!
    : initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
      });
  cached = getFirestore(app);
  return cached;
}

export { Timestamp };

/** Converts a stored timestamp (Firestore Timestamp, Date, or ISO string) to a Date. */
export function toDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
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
    const current = snap.exists
      ? Number((snap.data() as { value?: unknown }).value ?? 0) || 0
      : 0;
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
