// Database access for the standalone Cloudflare deployment: Firebase
// Firestore, talked to over its REST API from Cloudflare Workers.
//
// Why REST and not the Firebase Admin SDK: the Admin SDK talks to
// Firestore over gRPC/HTTP2 with Node libraries, which cannot run in the
// Cloudflare Workers runtime. The REST API does the same job with plain
// fetch + WebCrypto, both native to Workers. This module implements the
// small slice of the Firestore client API the app uses (collection /
// doc / where / limit / batch / runTransaction, Timestamp) on top of
// REST, so the rest of the server code reads exactly like the previous
// edition.
//
// Credentials come ONLY from environment bindings — never from a file in
// this repo and never hard-coded:
//   FIREBASE_PROJECT_ID   — the PostBoard Firebase project id
//   FIREBASE_CLIENT_EMAIL — the service account's client_email
//   FIREBASE_PRIVATE_KEY  — the service account's private_key (the value
//                           from the downloaded key JSON; paste it into
//                           Cloudflare as-is — escaped "\n" newlines and
//                           real newlines are both handled below)
// Create the service account in the Firebase console (Project settings →
// Service accounts → Generate new private key) for the PostBoard project
// (postboard-e3752) — do NOT reuse the Expenify Firebase project. The
// private key signs a short-lived JWT (RS256, WebCrypto) that is
// exchanged with Google for an OAuth access token; no key material ever
// leaves the Worker. See README.
import type { PostBoardEnv } from "./cf-env";

/* ------------------------------------------------------------------ */
/* Timestamp — same shape the app used from the Admin SDK              */
/* ------------------------------------------------------------------ */

export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds = 0) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    return Timestamp.fromDate(new Date());
  }

  static fromDate(date: Date): Timestamp {
    const ms = date.getTime();
    const seconds = Math.floor(ms / 1000);
    const nanoseconds = (ms - seconds * 1000) * 1_000_000;
    return new Timestamp(seconds, nanoseconds);
  }

  toDate(): Date {
    return new Date(
      this.seconds * 1000 + Math.floor(this.nanoseconds / 1_000_000),
    );
  }

  toMillis(): number {
    return this.toDate().getTime();
  }
}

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

/* ------------------------------------------------------------------ */
/* Firestore value codec (REST JSON form <-> plain JS values)          */
/* ------------------------------------------------------------------ */

type FsValue = Record<string, unknown>;
type FsFields = Record<string, FsValue>;

function encodeValue(value: unknown): FsValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (value instanceof Timestamp) {
    return { timestampValue: value.toDate().toISOString() };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === "object") {
    return {
      mapValue: { fields: encodeFields(value as Record<string, unknown>) },
    };
  }
  return { stringValue: String(value) };
}

function encodeFields(obj: Record<string, unknown>): FsFields {
  const out: FsFields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[k] = encodeValue(v);
  }
  return out;
}

function decodeValue(value: FsValue): unknown {
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) {
    return Timestamp.fromDate(new Date(value.timestampValue as string));
  }
  if ("arrayValue" in value) {
    const arr = value.arrayValue as { values?: FsValue[] };
    return (arr.values ?? []).map(decodeValue);
  }
  if ("mapValue" in value) {
    const map = value.mapValue as { fields?: FsFields };
    return decodeFields(map.fields ?? {});
  }
  return null;
}

function decodeFields(fields: FsFields): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

/* ------------------------------------------------------------------ */
/* Service-account auth: JWT (RS256 via WebCrypto) -> access token     */
/* ------------------------------------------------------------------ */

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let importedKey: CryptoKey | null = null;

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  if (importedKey) return importedKey;
  const body = pem
    .replace(/-----BEGIN [^-]+-----/, "")
    .replace(/-----END [^-]+-----/, "")
    .replace(/\s+/g, "");
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  importedKey = await crypto.subtle.importKey(
    "pkcs8",
    bytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return importedKey;
}

let tokenCache: { token: string; expiresAt: number } | null = null;

async function getAccessToken(env: PostBoardEnv): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.token;
  }
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const privateKey = (env.FIREBASE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const enc = (o: unknown) =>
    base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc(header)}.${enc(claim)}`;
  const key = await importPrivateKey(privateKey);
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(sig))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(
      "Could not sign in to Firebase with the service account. Check FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in the Cloudflare project's environment variables (see README).",
    );
  }
  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  tokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

/* ------------------------------------------------------------------ */
/* The Firestore client (REST transport, Admin-SDK-shaped surface)     */
/* ------------------------------------------------------------------ */

// Mirrors the Admin SDK's DocumentData: field values are `any`, which is
// what lets the app's document interfaces (server/schema.ts) flow into
// set()/update() and back out of data() exactly as they did before.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentData = { [field: string]: any };

interface FsWrite {
  kind: "set" | "update" | "delete";
  ref: DocumentReference;
  data?: DocumentData;
  merge?: boolean;
}

function writeToRest(w: FsWrite): Record<string, unknown> {
  if (w.kind === "delete") return { delete: w.ref.resourceName };
  const fields = encodeFields(w.data ?? {});
  const doc: Record<string, unknown> = {
    name: w.ref.resourceName,
    fields,
  };
  const out: Record<string, unknown> = { update: doc };
  if (w.kind === "update") {
    out.updateMask = { fieldPaths: Object.keys(w.data ?? {}) };
    out.currentDocument = { exists: true };
  } else if (w.merge) {
    out.updateMask = { fieldPaths: Object.keys(w.data ?? {}) };
  }
  return out;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRetryable(e: unknown): boolean {
  const s = (e as { status?: unknown }).status;
  return s === 409 || s === 429 || s === 500 || s === 503;
}

export class DocumentSnapshot {
  readonly exists: boolean;
  readonly id: string;
  readonly ref: DocumentReference;
  private readonly fields: DocumentData | undefined;

  constructor(ref: DocumentReference, fields: DocumentData | undefined) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = fields !== undefined;
    this.fields = fields;
  }

  data(): DocumentData | undefined {
    return this.fields;
  }
}

export class DocumentReference {
  readonly id: string;
  readonly collectionName: string;
  private readonly db: FirestoreDb;

  constructor(db: FirestoreDb, collectionName: string, id: string) {
    this.db = db;
    this.collectionName = collectionName;
    this.id = id;
  }

  get resourceName(): string {
    return `${this.db.documentsBase}/${this.collectionName}/${this.id}`;
  }

  async get(transactionId?: string): Promise<DocumentSnapshot> {
    const query = transactionId
      ? new URLSearchParams({ transaction: transactionId })
      : undefined;
    try {
      const data = (await this.db.request(this.resourceName, { query })) as {
        fields?: FsFields;
      };
      return new DocumentSnapshot(
        this,
        data.fields ? decodeFields(data.fields) : {},
      );
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        return new DocumentSnapshot(this, undefined);
      }
      throw e;
    }
  }

  async set<T extends object>(
    data: T,
    options?: { merge?: boolean },
  ): Promise<void> {
    const query = new URLSearchParams();
    if (options?.merge) {
      for (const k of Object.keys(data)) {
        query.append("updateMask.fieldPaths", k);
      }
    }
    await this.db.request(this.resourceName, {
      method: "PATCH",
      body: {
        name: this.resourceName,
        fields: encodeFields(data as Record<string, unknown>),
      },
      query,
    });
  }

  async update<T extends object>(data: T): Promise<void> {
    const query = new URLSearchParams();
    for (const k of Object.keys(data)) {
      query.append("updateMask.fieldPaths", k);
    }
    query.set("currentDocument.exists", "true");
    await this.db.request(this.resourceName, {
      method: "PATCH",
      body: {
        name: this.resourceName,
        fields: encodeFields(data as Record<string, unknown>),
      },
      query,
    });
  }

  async delete(): Promise<void> {
    await this.db.request(this.resourceName, { method: "DELETE" });
  }
}

interface QueryFilter {
  field: string;
  op: string;
  value: unknown;
}

function filterToRest(f: QueryFilter): Record<string, unknown> {
  const ops: Record<string, string> = {
    "==": "EQUAL",
    "!=": "NOT_EQUAL",
    "<": "LESS_THAN",
    "<=": "LESS_THAN_OR_EQUAL",
    ">": "GREATER_THAN",
    ">=": "GREATER_THAN_OR_EQUAL",
    in: "IN",
    "not-in": "NOT_IN",
    "array-contains": "ARRAY_CONTAINS",
  };
  const op = ops[f.op];
  if (!op) throw new Error(`Unsupported Firestore query operator: ${f.op}`);
  return {
    fieldFilter: {
      field: { fieldPath: f.field },
      op,
      value: encodeValue(f.value),
    },
  };
}

export class QuerySnapshot {
  readonly docs: DocumentSnapshot[];
  constructor(docs: DocumentSnapshot[]) {
    this.docs = docs;
  }
  get empty(): boolean {
    return this.docs.length === 0;
  }
  get size(): number {
    return this.docs.length;
  }
}

export class Query {
  protected readonly db: FirestoreDb;
  protected readonly collectionName: string;
  protected readonly filters: QueryFilter[];
  protected readonly limitCount: number | undefined;

  constructor(
    db: FirestoreDb,
    collectionName: string,
    filters: QueryFilter[] = [],
    limitCount?: number,
  ) {
    this.db = db;
    this.collectionName = collectionName;
    this.filters = filters;
    this.limitCount = limitCount;
  }

  where(field: string, op: string, value: unknown): Query {
    return new Query(
      this.db,
      this.collectionName,
      [...this.filters, { field, op, value }],
      this.limitCount,
    );
  }

  limit(n: number): Query {
    return new Query(this.db, this.collectionName, this.filters, n);
  }

  async get(): Promise<QuerySnapshot> {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: this.collectionName }],
    };
    if (this.filters.length === 1) {
      structuredQuery.where = filterToRest(this.filters[0]!);
    } else if (this.filters.length > 1) {
      structuredQuery.where = {
        compositeFilter: {
          op: "AND",
          filters: this.filters.map(filterToRest),
        },
      };
    }
    if (this.limitCount != null) structuredQuery.limit = this.limitCount;
    const rows = (await this.db.request(
      `${this.db.documentsBase}:runQuery`,
      { method: "POST", body: { structuredQuery } },
    )) as {
      document?: { name: string; fields?: FsFields };
    }[];
    const docs: DocumentSnapshot[] = [];
    for (const row of rows ?? []) {
      if (!row.document) continue;
      const id = row.document.name.split("/").pop() ?? "";
      const ref = new DocumentReference(this.db, this.collectionName, id);
      docs.push(
        new DocumentSnapshot(
          ref,
          row.document.fields ? decodeFields(row.document.fields) : {},
        ),
      );
    }
    return new QuerySnapshot(docs);
  }
}

export class CollectionReference extends Query {
  doc(id: string): DocumentReference {
    return new DocumentReference(this.db, this.collectionName, id);
  }
}

export class WriteBatch {
  private readonly db: FirestoreDb;
  private readonly writes: FsWrite[] = [];

  constructor(db: FirestoreDb) {
    this.db = db;
  }

  set<T extends object>(
    ref: DocumentReference,
    data: T,
    options?: { merge?: boolean },
  ): this {
    this.writes.push({
      kind: "set",
      ref,
      data: data as DocumentData,
      merge: options?.merge === true,
    });
    return this;
  }

  update<T extends object>(ref: DocumentReference, data: T): this {
    this.writes.push({ kind: "update", ref, data: data as DocumentData });
    return this;
  }

  delete(ref: DocumentReference): this {
    this.writes.push({ kind: "delete", ref });
    return this;
  }

  async commit(): Promise<void> {
    if (this.writes.length === 0) return;
    await this.db.batchWrite(this.writes.map(writeToRest));
  }
}

export class Transaction {
  private readonly db: FirestoreDb;
  private readonly transactionId: string;
  private readonly writes: FsWrite[] = [];

  constructor(db: FirestoreDb, transactionId: string) {
    this.db = db;
    this.transactionId = transactionId;
  }

  async get(ref: DocumentReference): Promise<DocumentSnapshot> {
    return ref.get(this.transactionId);
  }

  set<T extends object>(
    ref: DocumentReference,
    data: T,
    options?: { merge?: boolean },
  ): this {
    this.writes.push({
      kind: "set",
      ref,
      data: data as DocumentData,
      merge: options?.merge === true,
    });
    return this;
  }

  update<T extends object>(ref: DocumentReference, data: T): this {
    this.writes.push({ kind: "update", ref, data: data as DocumentData });
    return this;
  }

  delete(ref: DocumentReference): this {
    this.writes.push({ kind: "delete", ref });
    return this;
  }

  takeWrites(): Record<string, unknown>[] {
    return this.writes.map(writeToRest);
  }
}

export class FirestoreDb {
  readonly projectId: string;
  private readonly env: PostBoardEnv;

  constructor(env: PostBoardEnv) {
    this.env = env;
    this.projectId = (env.FIREBASE_PROJECT_ID ?? "").trim();
  }

  get databaseBase(): string {
    return `https://firestore.googleapis.com/v1/projects/${this.projectId}/databases/(default)`;
  }

  get documentsBase(): string {
    return `${this.databaseBase}/documents`;
  }

  collection(name: string): CollectionReference {
    return new CollectionReference(this, name);
  }

  batch(): WriteBatch {
    return new WriteBatch(this);
  }

  async request(
    url: string,
    init: {
      method?: string;
      body?: unknown;
      query?: URLSearchParams;
    } = {},
  ): Promise<unknown> {
    const token = await getAccessToken(this.env);
    const full = init.query ? `${url}?${init.query.toString()}` : url;
    const res = await fetch(full, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body !== undefined
          ? { "content-type": "application/json" }
          : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = "";
      try {
        const parsed = JSON.parse(text) as {
          error?: { message?: string };
        };
        detail = parsed.error?.message ?? "";
      } catch {
        detail = text.slice(0, 200);
      }
      throw new HttpError(
        res.status,
        `Firestore request failed (${res.status})${detail ? `: ${detail}` : ""}`,
      );
    }
    return text ? (JSON.parse(text) as unknown) : {};
  }

  async batchWrite(writes: Record<string, unknown>[]): Promise<void> {
    await this.request(`${this.databaseBase}:batchWrite`, {
      method: "POST",
      body: { writes },
    });
  }

  async runTransaction<T>(
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      const begin = (await this.request(
        `${this.databaseBase}:beginTransaction`,
        { method: "POST", body: {} },
      )) as { transaction?: string };
      const txId = begin.transaction ?? "";
      const tx = new Transaction(this, txId);
      try {
        const result = await fn(tx);
        await this.request(`${this.databaseBase}:commit`, {
          method: "POST",
          body: { writes: tx.takeWrites(), transaction: txId },
        });
        return result;
      } catch (e) {
        lastError = e;
        if (!isRetryable(e)) throw e;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Firestore transaction failed. Please try again.");
  }
}

export type Db = FirestoreDb;

let cached: FirestoreDb | null = null;
let cachedProject = "";

export function getDb(env: PostBoardEnv): FirestoreDb {
  const projectId = (env.FIREBASE_PROJECT_ID ?? "").trim();
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const privateKey = (env.FIREBASE_PRIVATE_KEY ?? "").trim();
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in the Cloudflare Pages project's environment variables (see README).",
    );
  }
  if (cached && cachedProject === projectId) return cached;
  cached = new FirestoreDb(env);
  cachedProject = projectId;
  return cached;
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
