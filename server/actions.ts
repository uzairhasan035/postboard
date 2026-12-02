// PostBoard server actions — standalone Vercel edition.
//
// A faithful port of the Muse original's actions: same action names, same
// request/response shapes, same rules (Google-only sign-in verified with
// Google, per-account data scoping, the owner's legacy-data claim, Next
// Available posting slots, honest Connected state). The differences are
// only where the Muse runtime itself provided something:
//   - database: Firebase Firestore via the Admin SDK (FIREBASE_* env
//     vars) instead of the Muse database — see db.ts
//   - media: Vercel Blob instead of Muse blob storage
//   - Google client ID: GOOGLE_CLIENT_ID env var, or the value saved from
//     the login screen exactly as in the original
//   - publishing / connection checks / AI captions: see publish.ts and the
//     notes on those actions — no Muse agent exists here, and the code
//     says so instead of pretending.
import { z } from "zod";
import type {
  Channel as ChannelOut,
  Dashboard,
  Group as GroupOut,
  LibraryItem as LibraryOut,
  Ok,
  Post as PostOut,
  PostTarget as TargetOut,
  Profile,
} from "./actionTypes.js";
import type { PostBoardEnv } from "./env.js";
import {
  Timestamp,
  getDb,
  getDocById,
  nextId,
  toDate,
  toIso,
  toIsoRequired,
  type Db,
} from "./db.js";
import { getGoogleClientId } from "./env.js";
import {
  OAUTH_ENABLED,
  PLATFORM_LABELS,
  TokenDead,
  buildAuthorizeUrl,
  completeOAuth,
  connectionsForUser,
  deleteConnection,
  deleteSetting,
  disconnectChannelInternal,
  fetchPlatformProfile,
  freshAccessToken,
  getConnection,
  getSetting,
  oauthDef,
  pktStamp,
  setSetting,
} from "./oauth.js";
import type { PlatformApp, RefreshResult } from "./actionTypes.js";
import { dispatchPublish, publishDuePosts, settlePost } from "./publish.js";
import { isBlobUrl, mediaProxyUrl, putMedia } from "./storage.js";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import {
  COLLECTIONS,
  PLATFORMS,
  POST_STATUSES,
  TARGET_STATUSES,
  type ChannelConnectionDoc,
  type ChannelDoc,
  type GroupDoc,
  type LibraryItemDoc,
  type PostDoc,
  type PostTargetDoc,
  type UserDoc,
} from "./schema.js";

const platformEnum = z.enum(PLATFORMS);
const postStatusEnum = z.enum(POST_STATUSES);
const targetStatusEnum = z.enum(TARGET_STATUSES);
void postStatusEnum;
void targetStatusEnum;

const scheduleDay = z.object({
  day: z.number().int().min(0).max(6),
  enabled: z.boolean(),
  times: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(12),
});

interface Schedule {
  timezone: string;
  goalPerWeek: number | null;
  days: z.infer<typeof scheduleDay>[];
}

/* ---------- Timezones ---------- */

/** The account/channel default zone. Schedules saved before real timezone
 * support stored the bare city name "Karachi"; that value (and anything
 * unrecognised) normalises to this IANA id. */
const DEFAULT_TIMEZONE = "Asia/Karachi";

function isValidTimezone(v: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

function normalizeTimezone(v: unknown): string {
  if (typeof v !== "string" || !v) return DEFAULT_TIMEZONE;
  const candidate = v === "Karachi" ? DEFAULT_TIMEZONE : v;
  return isValidTimezone(candidate) ? candidate : DEFAULT_TIMEZONE;
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtfFor(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfCache.set(tz, f);
  }
  return f;
}

/** Minutes east of UTC for `tz` at `date` (DST-aware, via Intl). */
function tzOffsetMinutes(tz: string, date: Date): number {
  const parts = dtfFor(tz).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The UTC instant of a wall-clock time in `tz`. */
function zonedTimeToDate(
  tz: string,
  y: number,
  mo: number,
  d: number,
  hh: number,
  mm: number,
): Date {
  const guess = Date.UTC(y, mo - 1, d, hh, mm);
  let utc = guess - tzOffsetMinutes(tz, new Date(guess)) * 60000;
  const refined = guess - tzOffsetMinutes(tz, new Date(utc)) * 60000;
  if (refined !== utc) utc = refined;
  return new Date(utc);
}

/** The calendar date (y/mo/d) that `date` falls on in `tz`. */
function zoneDateParts(
  tz: string,
  date: Date,
): { y: number; mo: number; d: number } {
  const parts = dtfFor(tz).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), mo: get("month"), d: get("day") };
}

function defaultSchedule(): Schedule {
  return {
    timezone: DEFAULT_TIMEZONE,
    goalPerWeek: null,
    days: Array.from({ length: 7 }, (_, day) => ({
      day,
      enabled: true,
      times: ["09:00", "16:00"],
    })),
  };
}

function parseSchedule(json: string): Schedule {
  if (!json) return defaultSchedule();
  try {
    const raw = JSON.parse(json) as Partial<Schedule>;
    const base = defaultSchedule();
    const days = base.days.map((d) => {
      const found = raw.days?.find((x) => x.day === d.day);
      if (!found) return d;
      return {
        day: d.day,
        enabled: found.enabled !== false,
        times: (found.times ?? []).filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 12),
      };
    });
    return {
      timezone: normalizeTimezone(raw.timezone),
      goalPerWeek: typeof raw.goalPerWeek === "number" ? raw.goalPerWeek : null,
      days,
    };
  } catch {
    return defaultSchedule();
  }
}

function serGroup(r: GroupDoc): GroupOut {
  return { id: r.id, name: r.name, createdAt: toIsoRequired(r.createdAt) };
}

/**
 * Media references are directly servable URLs in this deployment, with
 * one exception: uploads live in the Vercel Blob store, which is
 * configured for PRIVATE access, so a stored blob URL is served to the
 * browser through the same-origin /api/media proxy instead of handed
 * out raw (a raw private blob URL would not load). The seeded library
 * videos are static files served from client/public/ ("/library/…").
 * Anything else is not a URL we can serve, so it resolves to null —
 * same contract as the original.
 */
function blobUrl(key: string | null): string | null {
  if (!key) return null;
  if (isBlobUrl(key)) return mediaProxyUrl(key);
  if (key.startsWith("https://") || key.startsWith("/")) return key;
  return null;
}

function serChannel(
  r: ChannelDoc,
  conn?: ChannelConnectionDoc | null,
): ChannelOut {
  return {
    id: r.id,
    platform: r.platform,
    handle: r.handle,
    displayName: r.displayName,
    groupId: r.groupId ?? null,
    avatarBlobUrl: blobUrl(r.avatarBlobKey ?? null),
    connected: r.connected === 1,
    connectionNote: r.connectionNote ?? null,
    oauthConnected: !!conn,
    lastVerifiedAt: conn ? toIso(conn.verifiedAt) : null,
    platformAccountId: conn?.accountId ? conn.accountId : null,
    schedule: parseSchedule(r.scheduleJson ?? ""),
    createdAt: toIsoRequired(r.createdAt),
  };
}

function serTarget(r: PostTargetDoc): TargetOut {
  return {
    id: r.id,
    channelId: r.channelId,
    platform: r.platform,
    handle: r.handle,
    status: r.status,
    externalUrl: r.externalUrl,
    views: r.views,
    note: r.note,
    error: r.error,
    publishedAt: toIso(r.publishedAt),
  };
}

function serPost(r: PostDoc, targets: PostTargetDoc[]): PostOut {
  return {
    id: r.id,
    title: r.title,
    content: r.content,
    platformCaptions: r.platformCaptions ?? "",
    hashtags: r.hashtags,
    mediaUrl: r.mediaUrl,
    mediaBlobUrl: blobUrl(r.mediaBlobKey),
    mediaBlobKey: r.mediaBlobKey,
    mediaMime: r.mediaMime,
    mediaName: r.mediaName,
    thumbnailBlobUrl: blobUrl(r.thumbnailBlobKey ?? null),
    thumbnailBlobKey: r.thumbnailBlobKey ?? null,
    thumbnailMime: r.thumbnailMime ?? null,
    thumbnailName: r.thumbnailName ?? null,
    linkUrl: r.linkUrl,
    firstComment: r.firstComment,
    libraryItemId: r.libraryItemId,
    status: r.status,
    scheduledAt: toIso(r.scheduledAt),
    publishedAt: toIso(r.publishedAt),
    createdAt: toIsoRequired(r.createdAt),
    updatedAt: toIsoRequired(r.updatedAt),
    targets: targets.map(serTarget),
  };
}

function serLibrary(r: LibraryItemDoc): LibraryOut {
  return {
    id: r.id,
    title: r.title,
    mediaUrl: r.mediaUrl,
    mediaBlobKey: r.mediaBlobKey,
    mediaBlobUrl: blobUrl(r.mediaBlobKey),
    mediaMime: r.mediaMime,
    mediaName: r.mediaName,
    source: r.source,
    durationLabel: r.durationLabel,
    createdAt: toIsoRequired(r.createdAt),
  };
}

async function targetsForPosts(
  db: Db,
  postIds: number[],
): Promise<PostTargetDoc[]> {
  const out: PostTargetDoc[] = [];
  // Firestore "in" queries accept at most 30 values — chunk the lookups.
  for (let i = 0; i < postIds.length; i += 30) {
    const chunk = postIds.slice(i, i + 30);
    const snap = await db
      .collection(COLLECTIONS.postTargets)
      .where("postId", "in", chunk)
      .get();
    for (const d of snap.docs) out.push(d.data() as PostTargetDoc);
  }
  return out.sort((a, b) => a.id - b.id);
}

async function targetsOfPost(db: Db, postId: number): Promise<PostTargetDoc[]> {
  const snap = await db
    .collection(COLLECTIONS.postTargets)
    .where("postId", "==", postId)
    .get();
  return snap.docs
    .map((d) => d.data() as PostTargetDoc)
    .sort((a, b) => a.id - b.id);
}

async function loadPosts(db: Db, userId: number): Promise<PostOut[]> {
  const snap = await db
    .collection(COLLECTIONS.posts)
    .where("userId", "==", userId)
    .get();
  const rows = snap.docs
    .map((d) => d.data() as PostDoc)
    .sort((a, b) => b.id - a.id)
    .slice(0, 200);
  const allTargets = rows.length
    ? await targetsForPosts(
        db,
        rows.map((r) => r.id),
      )
    : [];
  const byPost = new Map<number, PostTargetDoc[]>();
  for (const t of allTargets) {
    const list = byPost.get(t.postId) ?? [];
    list.push(t);
    byPost.set(t.postId, list);
  }
  return rows.map((r) => serPost(r, byPost.get(r.id) ?? []));
}

/** Fetches channels by id (in the order asked for), optionally scoped to one owner. */
async function channelsByIds(
  db: Db,
  channelIds: number[],
  userId?: number,
): Promise<ChannelDoc[]> {
  const out: ChannelDoc[] = [];
  const seen = new Set<number>();
  for (const id of channelIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const row = await getDocById<ChannelDoc>(db, COLLECTIONS.channels, id);
    if (!row) continue;
    if (userId != null && row.userId !== userId) continue;
    out.push(row);
  }
  return out;
}

/**
 * The next free posting slot for a set of channels. Each channel's slots
 * are wall-clock times in that channel's own timezone; the result unions
 * every selected channel's enabled slots, skips slots already taken by
 * queued/scheduled posts, and returns the earliest instant after now.
 */
async function nextAvailableSlot(
  db: Db,
  channelIds: number[],
  excludePostId?: number,
  userId?: number,
): Promise<Date | null> {
  if (channelIds.length === 0) return null;
  const channelRows = await channelsByIds(db, channelIds, userId);
  const schedules = channelRows.map((c) => parseSchedule(c.scheduleJson ?? ""));
  let existing: PostDoc[];
  if (userId != null) {
    const snap = await db
      .collection(COLLECTIONS.posts)
      .where("userId", "==", userId)
      .get();
    existing = snap.docs
      .map((d) => d.data() as PostDoc)
      .filter((p) => p.status === "queued" || p.status === "scheduled");
  } else {
    const snap = await db
      .collection(COLLECTIONS.posts)
      .where("status", "in", ["queued", "scheduled"])
      .get();
    existing = snap.docs.map((d) => d.data() as PostDoc);
  }
  const taken = new Set<number>();
  for (const p of existing) {
    if (excludePostId != null && p.id === excludePostId) continue;
    const at = toDate(p.scheduledAt);
    if (at) taken.add(Math.floor(at.getTime() / 60000));
  }
  const now = new Date();
  let best: Date | null = null;
  for (const sched of schedules) {
    const tz = normalizeTimezone(sched.timezone);
    const today = zoneDateParts(tz, now);
    for (let offset = 0; offset <= 21; offset++) {
      const base = new Date(Date.UTC(today.y, today.mo - 1, today.d + offset, 12, 0, 0));
      const weekday = base.getUTCDay();
      const dayCfg = sched.days.find((d) => d.day === weekday);
      if (!dayCfg || !dayCfg.enabled) continue;
      for (const t of dayCfg.times) {
        const [hh = 0, mm = 0] = t.split(":").map(Number);
        const candidate = zonedTimeToDate(
          tz,
          base.getUTCFullYear(),
          base.getUTCMonth() + 1,
          base.getUTCDate(),
          hh,
          mm,
        );
        if (candidate.getTime() <= now.getTime() + 60_000) continue;
        if (taken.has(Math.floor(candidate.getTime() / 60000))) continue;
        if (!best || candidate.getTime() < best.getTime()) best = candidate;
      }
      // Once a whole further day in this zone starts after the best
      // candidate found so far, this schedule can offer nothing earlier.
      if (
        best &&
        offset >= 1 &&
        zonedTimeToDate(tz, base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), 0, 0).getTime() >
          best.getTime()
      ) {
        break;
      }
    }
  }
  return best;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const OWNER_EMAIL = "uzair.hasan035@gmail.com";
const authField = { sessionToken: z.string().max(200).nullable().optional() };

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function serProfile(r: UserDoc): Profile {
  return {
    id: r.id,
    email: r.email,
    googleName: r.googleName,
    displayName: r.displayName || r.googleName || r.email,
    avatarUrl: blobUrl(r.avatarBlobKey ?? null) ?? r.googleAvatarUrl ?? null,
    googleAvatarUrl: r.googleAvatarUrl ?? null,
    hasCustomAvatar: !!r.avatarBlobKey,
    timezone: normalizeTimezone(r.timezone),
    createdAt: toIsoRequired(r.createdAt),
    lastLoginAt: toIsoRequired(r.lastLoginAt),
  };
}

async function resolveUser(db: Db, token: string | null | undefined): Promise<UserDoc | null> {
  if (!token) return null;
  const hash = await sha256Hex(token);
  const snap = await db
    .collection(COLLECTIONS.sessions)
    .where("tokenHash", "==", hash)
    .limit(1)
    .get();
  const sess = snap.docs[0]?.data() as
    | { id: number; userId: number; expiresAt: unknown }
    | undefined;
  if (!sess) return null;
  const expiresAt = toDate(sess.expiresAt);
  if (!expiresAt || expiresAt.getTime() <= Date.now()) {
    await db.collection(COLLECTIONS.sessions).doc(String(sess.id)).delete();
    return null;
  }
  return getDocById<UserDoc>(db, COLLECTIONS.users, sess.userId);
}

async function requireUser(db: Db, token: string | null | undefined): Promise<UserDoc> {
  const u = await resolveUser(db, token);
  if (!u) throw new Error("Please sign in with Google to continue.");
  return u;
}

/** Attach all pre-account (legacy, userId null) data to the owner account. Only the owner email claims it. */
async function claimLegacy(db: Db, user: UserDoc): Promise<void> {
  if (user.email !== OWNER_EMAIL) return;
  const collections = [
    COLLECTIONS.groups,
    COLLECTIONS.channels,
    COLLECTIONS.posts,
    COLLECTIONS.libraryItems,
  ] as const;
  for (const name of collections) {
    const snap = await db.collection(name).where("userId", "==", null).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = db.batch();
      for (const doc of snap.docs.slice(i, i + 400)) {
        batch.update(doc.ref, { userId: user.id });
      }
      await batch.commit();
    }
  }
}

async function ownedChannel(db: Db, user: UserDoc, id: number): Promise<ChannelDoc> {
  const row = await getDocById<ChannelDoc>(db, COLLECTIONS.channels, id);
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That channel no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await getDocById<ChannelDoc>(db, COLLECTIONS.channels, id); if (!r2 || r2.userId !== user.id) throw new Error("That channel no longer exists."); return r2; }
  return row;
}
async function ownedGroup(db: Db, user: UserDoc, id: number): Promise<GroupDoc> {
  const row = await getDocById<GroupDoc>(db, COLLECTIONS.groups, id);
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That group no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await getDocById<GroupDoc>(db, COLLECTIONS.groups, id); if (!r2 || r2.userId !== user.id) throw new Error("That group no longer exists."); return r2; }
  return row;
}
async function ownedPost(db: Db, user: UserDoc, id: number): Promise<PostDoc> {
  const row = await getDocById<PostDoc>(db, COLLECTIONS.posts, id);
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That post no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await getDocById<PostDoc>(db, COLLECTIONS.posts, id); if (!r2 || r2.userId !== user.id) throw new Error("That post no longer exists."); return r2; }
  return row;
}
async function ownedLibrary(db: Db, user: UserDoc, id: number): Promise<LibraryItemDoc> {
  const row = await getDocById<LibraryItemDoc>(db, COLLECTIONS.libraryItems, id);
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That library item no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await getDocById<LibraryItemDoc>(db, COLLECTIONS.libraryItems, id); if (!r2 || r2.userId !== user.id) throw new Error("That library item no longer exists."); return r2; }
  return row;
}

const okResponse: Ok = { ok: true };

interface ActionDef {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  request: z.ZodType<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (db: Db, args: any, env: PostBoardEnv) => Promise<unknown>;
}

function defineAction(def: ActionDef): ActionDef {
  return def;
}

export const Actions: Record<string, ActionDef> = {
  getAuthConfig: defineAction({
    request: z.object({}),
    handler: async (db, _args, env) => {
      return { googleClientId: await getGoogleClientId(db, env) };
    },
  }),

  setGoogleClientId: defineAction({
    request: z.object({ ...authField, clientId: z.string().trim().min(10).max(200).regex(/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/, "That doesn't look like a Google OAuth client ID (it ends in .apps.googleusercontent.com).") }),
    handler: async (db, args, env): Promise<Ok> => {
      const ref = db.collection(COLLECTIONS.settings).doc("google_client_id");
      const snap = await ref.get();
      const existing = snap.exists
        ? String((snap.data() as { value?: unknown }).value ?? "").trim()
        : "";
      // When GOOGLE_CLIENT_ID is set as an env var it always wins, so a
      // saved value can only be changed by a signed-in user — same rule as
      // the original's "already set" case.
      if (existing || env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID) {
        await requireUser(db, args.sessionToken);
      }
      await ref.set(
        { key: "google_client_id", value: args.clientId },
        { merge: true },
      );
      return okResponse;
    },
  }),

  signInWithGoogle: defineAction({
    request: z.object({
      ...authField,
      idToken: z.string().min(10).max(8192).optional(),
      accessToken: z.string().min(10).max(4096).optional(),
    }),
    handler: async (db, args, env): Promise<{ token: string; profile: Profile }> => {
      const clientId = await getGoogleClientId(db, env);
      if (!clientId) throw new Error("Google sign-in is not set up yet. Add the Google OAuth client ID first.");
      // Verify the sign-in with Google: tokeninfo checks the token and
      // returns the claims only for a genuine, unexpired Google token.
      let claims: Record<string, unknown>;
      if (args.accessToken) {
        // The plain "Sign in with Google" button opens Google's account
        // chooser popup and returns an access token. Verify it with
        // Google's tokeninfo (audience + expiry + verified email), then
        // read the name and picture from Google's userinfo endpoint.
        let info: Record<string, unknown>;
        try {
          const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(args.accessToken)}`, { signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error("invalid");
          info = (await res.json()) as Record<string, unknown>;
        } catch {
          throw new Error("Google could not verify that sign-in. Please try again.");
        }
        let profileClaims: Record<string, unknown> = {};
        try {
          const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
            headers: { Authorization: `Bearer ${args.accessToken}` },
            signal: AbortSignal.timeout(10_000),
          });
          if (res.ok) profileClaims = (await res.json()) as Record<string, unknown>;
        } catch {
          // Name/picture are optional — the verified tokeninfo claims
          // above are what the sign-in is checked against.
        }
        claims = {
          ...profileClaims,
          aud: info.aud,
          iss: "https://accounts.google.com",
          exp: info.exp,
          email: typeof info.email === "string" ? info.email : profileClaims.email,
          email_verified: info.email_verified ?? profileClaims.email_verified,
        };
      } else if (args.idToken) {
        try {
          const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(args.idToken)}`, { signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error("invalid");
          claims = (await res.json()) as Record<string, unknown>;
        } catch {
          throw new Error("Google could not verify that sign-in. Please try again.");
        }
      } else {
        throw new Error("Google sign-in didn't finish. Please try again.");
      }
      const aud = typeof claims.aud === "string" ? claims.aud : "";
      const iss = typeof claims.iss === "string" ? claims.iss : "";
      const exp = Number(claims.exp ?? 0);
      const emailRaw = typeof claims.email === "string" ? claims.email : "";
      const emailVerified = claims.email_verified === true || claims.email_verified === "true";
      if (aud !== clientId) throw new Error("That Google sign-in was not issued for PostBoard.");
      if (iss !== "accounts.google.com" && iss !== "https://accounts.google.com") throw new Error("That sign-in did not come from Google.");
      if (!exp || exp * 1000 <= Date.now()) throw new Error("That Google sign-in has expired. Please try again.");
      if (!emailRaw || !emailVerified) throw new Error("Your Google email is not verified, so it can't be used to sign in.");
      const email = emailRaw.toLowerCase();
      const googleName = typeof claims.name === "string" && claims.name ? claims.name : email.split("@")[0] || email;
      const avatarUrl = typeof claims.picture === "string" ? claims.picture : "";
      const now = new Date();
      const existingSnap = await db
        .collection(COLLECTIONS.users)
        .where("email", "==", email)
        .limit(1)
        .get();
      let user = existingSnap.docs[0]?.data() as UserDoc | undefined;
      if (!user) {
        const id = await nextId(db, COLLECTIONS.users);
        user = {
          id,
          email,
          googleName,
          displayName: googleName,
          googleAvatarUrl: avatarUrl ? avatarUrl : null,
          avatarBlobKey: null,
          createdAt: Timestamp.fromDate(now),
          lastLoginAt: Timestamp.fromDate(now),
        };
        await db.collection(COLLECTIONS.users).doc(String(id)).set(user);
      } else {
        const patch = {
          googleName,
          googleAvatarUrl: avatarUrl ? avatarUrl : user.googleAvatarUrl,
          lastLoginAt: Timestamp.fromDate(now),
        };
        await db
          .collection(COLLECTIONS.users)
          .doc(String(user.id))
          .update(patch);
        user = { ...user, ...patch };
      }
      await claimLegacy(db, user);
      const token = randomToken();
      const hash = await sha256Hex(token);
      const sessionId = await nextId(db, COLLECTIONS.sessions);
      await db
        .collection(COLLECTIONS.sessions)
        .doc(String(sessionId))
        .set({
          id: sessionId,
          tokenHash: hash,
          userId: user.id,
          createdAt: Timestamp.fromDate(now),
          expiresAt: Timestamp.fromDate(
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          ),
        });
      return { token, profile: serProfile(user) };
    },
  }),

  getSession: defineAction({
    request: z.object({ ...authField }),
    handler: async (db, args): Promise<{ profile: Profile | null }> => {
      const user = await resolveUser(db, args.sessionToken);
      if (!user) return { profile: null };
      await claimLegacy(db, user);
      return { profile: serProfile(user) };
    },
  }),

  logout: defineAction({
    request: z.object({ ...authField }),
    handler: async (db, args): Promise<Ok> => {
      if (args.sessionToken) {
        const hash = await sha256Hex(args.sessionToken);
        const snap = await db
          .collection(COLLECTIONS.sessions)
          .where("tokenHash", "==", hash)
          .get();
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = db.batch();
          for (const doc of snap.docs.slice(i, i + 400)) batch.delete(doc.ref);
          await batch.commit();
        }
      }
      return okResponse;
    },
  }),

  updateProfile: defineAction({
    request: z.object({ ...authField,
      displayName: z.string().trim().min(1).max(120).optional(),
      avatarBlobKey: z.string().max(300).nullable().optional(),
    }),
    handler: async (db, args): Promise<{ profile: Profile }> => {
      const user = await requireUser(db, args.sessionToken);
      const patch: { displayName?: string; avatarBlobKey?: string | null } = {};
      if (args.displayName !== undefined) patch.displayName = args.displayName;
      if (args.avatarBlobKey !== undefined) patch.avatarBlobKey = args.avatarBlobKey;
      if (Object.keys(patch).length) {
        await db
          .collection(COLLECTIONS.users)
          .doc(String(user.id))
          .update(patch);
      }
      const updated =
        (await getDocById<UserDoc>(db, COLLECTIONS.users, user.id)) ?? user;
      return { profile: serProfile(updated) };
    },
  }),

  setAccountTimezone: defineAction({
    request: z.object({ ...authField,
      timezone: z.string().trim().min(1).max(60),
    }),
    handler: async (db, args): Promise<{ profile: Profile }> => {
      const user = await requireUser(db, args.sessionToken);
      if (!isValidTimezone(args.timezone)) {
        throw new Error("That is not a recognised timezone — pick one from the list.");
      }
      await db
        .collection(COLLECTIONS.users)
        .doc(String(user.id))
        .update({ timezone: args.timezone });
      const updated =
        (await getDocById<UserDoc>(db, COLLECTIONS.users, user.id)) ?? user;
      return { profile: serProfile(updated) };
    },
  }),

  getDashboard: defineAction({
    request: z.object({ ...authField }),
    handler: async (db, args): Promise<Dashboard> => {
      const user = await resolveUser(db, args.sessionToken);
      if (!user) {
        return {
          needsAuth: true,
          profile: null,
          groups: [],
          channels: [],
          posts: [],
          library: [],
          stats: { channelsConnected: 0, channelsTotal: 0, queued: 0, scheduled: 0, drafts: 0, published: 0, failed: 0 },
        };
      }
      await claimLegacy(db, user);
      const groupSnap = await db
        .collection(COLLECTIONS.groups)
        .where("userId", "==", user.id)
        .get();
      const groupRows = groupSnap.docs
        .map((d) => d.data() as GroupDoc)
        .sort((a, b) => a.id - b.id);
      const channelSnap = await db
        .collection(COLLECTIONS.channels)
        .where("userId", "==", user.id)
        .get();
      const channelRows = channelSnap.docs
        .map((d) => d.data() as ChannelDoc)
        .sort((a, b) => a.id - b.id);
      const connByChannel = await connectionsForUser(db, user.id);
      const posts = await loadPosts(db, user.id);
      const libSnap = await db
        .collection(COLLECTIONS.libraryItems)
        .where("userId", "==", user.id)
        .get();
      const libRows = libSnap.docs
        .map((d) => d.data() as LibraryItemDoc)
        .sort((a, b) => a.id - b.id);
      return {
        needsAuth: false,
        profile: serProfile(user),
        groups: groupRows.map(serGroup),
        channels: channelRows.map((r) => serChannel(r, connByChannel.get(r.id) ?? null)),
        posts,
        library: libRows.map(serLibrary),
        stats: {
          channelsConnected: channelRows.filter((c) => c.connected === 1).length,
          channelsTotal: channelRows.length,
          queued: posts.filter((p) => p.status === "queued").length,
          scheduled: posts.filter((p) => p.status === "scheduled").length,
          drafts: posts.filter((p) => p.status === "draft").length,
          published: posts.filter(
            (p) => p.status === "published" || p.status === "partial",
          ).length,
          failed: posts.filter((p) => p.status === "failed").length,
        },
      };
    },
  }),

  createGroup: defineAction({
    request: z.object({ ...authField, name: z.string().trim().min(1).max(120) }),
    handler: async (db, args): Promise<{ group: GroupOut }> => {
      const user = await requireUser(db, args.sessionToken);
      const id = await nextId(db, COLLECTIONS.groups);
      const row: GroupDoc = {
        id,
        name: args.name,
        userId: user.id,
        createdAt: Timestamp.now(),
      };
      await db.collection(COLLECTIONS.groups).doc(String(id)).set(row);
      return { group: serGroup(row) };
    },
  }),

  renameGroup: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      name: z.string().trim().min(1).max(120),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedGroup(db, user, args.id);
      await db
        .collection(COLLECTIONS.groups)
        .doc(String(args.id))
        .update({ name: args.name });
      return okResponse;
    },
  }),

  deleteGroup: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedGroup(db, user, args.id);
      const snap = await db
        .collection(COLLECTIONS.channels)
        .where("groupId", "==", args.id)
        .get();
      const mine = snap.docs.filter(
        (d) => (d.data() as ChannelDoc).userId === user.id,
      );
      for (let i = 0; i < mine.length; i += 400) {
        const batch = db.batch();
        for (const doc of mine.slice(i, i + 400)) {
          batch.update(doc.ref, { groupId: null });
        }
        await batch.commit();
      }
      await db.collection(COLLECTIONS.groups).doc(String(args.id)).delete();
      return okResponse;
    },
  }),

  addChannel: defineAction({
    request: z.object({ ...authField,
      platform: platformEnum,
      handle: z.string().trim().min(1).max(120),
      displayName: z.string().trim().max(120).default(""),
      groupId: z.number().int().nullable().default(null),
      connected: z.boolean().default(false),
    }),
    handler: async (db, args): Promise<{ channel: ChannelOut }> => {
      const user = await requireUser(db, args.sessionToken);
      if (args.groupId != null) await ownedGroup(db, user, args.groupId);
      const id = await nextId(db, COLLECTIONS.channels);
      const row: ChannelDoc = {
        id,
        platform: args.platform,
        handle: args.handle,
        displayName: args.displayName || args.handle,
        groupId: args.groupId,
        userId: user.id,
        avatarBlobKey: null,
        connected: args.connected ? 1 : 0,
        connectionNote: null,
        // New channels inherit the account timezone (Buffer behaviour).
        scheduleJson: JSON.stringify({
          ...defaultSchedule(),
          timezone: normalizeTimezone(user.timezone),
        }),
        createdAt: Timestamp.now(),
      };
      await db.collection(COLLECTIONS.channels).doc(String(id)).set(row);
      return { channel: serChannel(row) };
    },
  }),

  setChannelGroup: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      groupId: z.number().int().nullable(),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      if (args.groupId != null) await ownedGroup(db, user, args.groupId);
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.id))
        .update({ groupId: args.groupId });
      return okResponse;
    },
  }),

  setChannelAvatar: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      blobKey: z.string().max(300).nullable(),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.id))
        .update({ avatarBlobKey: args.blobKey });
      return okResponse;
    },
  }),

  setChannelConnected: defineAction({
    request: z.object({ ...authField, id: z.number().int(), connected: z.boolean() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      if (args.connected) {
        throw new Error(
          "Connecting happens through the platform's own sign-in — use Connect on the channel and approve PostBoard on the platform; the channel is marked Connected only when that sign-in verifies.",
        );
      }
      await disconnectChannelInternal(db, args.id);
      return okResponse;
    },
  }),

  disconnectChannel: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      await disconnectChannelInternal(db, args.id);
      return okResponse;
    },
  }),

  getPlatformApps: defineAction({
    request: z.object({ ...authField }),
    handler: async (db, args): Promise<{ apps: PlatformApp[] }> => {
      await requireUser(db, args.sessionToken);
      const apps: PlatformApp[] = [];
      for (const platform of OAUTH_ENABLED) {
        const clientId = await getSetting(db, `oauth_${platform}_client_id`);
        const secret = await getSetting(db, `oauth_${platform}_client_secret`);
        apps.push({
          platform,
          label: PLATFORM_LABELS[platform],
          clientId: clientId ? clientId : null,
          hasSecret: !!secret,
          configured: !!clientId && !!secret,
        });
      }
      return { apps };
    },
  }),

  savePlatformApp: defineAction({
    request: z.object({ ...authField,
      platform: platformEnum,
      clientId: z.string().trim().min(4).max(300),
      clientSecret: z.string().trim().max(500).optional(),
    }),
    handler: async (db, args): Promise<Ok> => {
      await requireUser(db, args.sessionToken);
      if (!OAUTH_ENABLED.includes(args.platform)) {
        throw new Error(
          `Real sign-in for ${PLATFORM_LABELS[args.platform as keyof typeof PLATFORM_LABELS]} isn't built into PostBoard yet — only YouTube, Instagram, Facebook and Threads connect for real right now.`,
        );
      }
      await setSetting(db, `oauth_${args.platform}_client_id`, args.clientId);
      if (args.clientSecret) {
        await setSetting(db, `oauth_${args.platform}_client_secret`, args.clientSecret);
      }
      return okResponse;
    },
  }),

  removePlatformApp: defineAction({
    request: z.object({ ...authField, platform: platformEnum }),
    handler: async (db, args): Promise<Ok> => {
      await requireUser(db, args.sessionToken);
      await deleteSetting(db, `oauth_${args.platform}_client_id`);
      await deleteSetting(db, `oauth_${args.platform}_client_secret`);
      return okResponse;
    },
  }),

  startChannelOAuth: defineAction({
    request: z.object({ ...authField,
      platform: platformEnum,
      channelId: z.number().int().nullable().default(null),
      groupId: z.number().int().nullable().default(null),
      redirectUri: z.string().trim().min(8).max(500),
    }),
    handler: async (db, args): Promise<{ authorizeUrl: string; platform: (typeof PLATFORMS)[number] }> => {
      const user = await requireUser(db, args.sessionToken);
      const def = oauthDef(args.platform);
      void def;
      if (!/^https:\/\//.test(args.redirectUri) && !/^http:\/\/localhost/.test(args.redirectUri)) {
        throw new Error("The sign-in return address must be an https address.");
      }
      if (args.channelId != null) {
        const ch = await ownedChannel(db, user, args.channelId);
        if (ch.platform !== args.platform) {
          throw new Error("That channel belongs to a different platform.");
        }
      }
      if (args.groupId != null) await ownedGroup(db, user, args.groupId);
      const authorizeUrl = await buildAuthorizeUrl(db, {
        userId: user.id,
        platform: args.platform,
        channelId: args.channelId,
        groupId: args.groupId,
        redirectUri: args.redirectUri,
      });
      return { authorizeUrl, platform: args.platform };
    },
  }),

  completeChannelOAuth: defineAction({
    request: z.object({ ...authField,
      code: z.string().trim().min(4).max(4000),
      state: z.string().trim().min(16).max(300),
    }),
    handler: async (db, args, env): Promise<{ channel: ChannelOut; platform: (typeof PLATFORMS)[number] }> => {
      const user = await requireUser(db, args.sessionToken);
      const { channel, platform } = await completeOAuth(db, env, {
        code: args.code,
        state: args.state,
        expectedUserId: user.id,
      });
      const conn = await getConnection(db, channel.id);
      return { channel: serChannel(channel, conn), platform };
    },
  }),

  refreshChannelConnection: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<RefreshResult> => {
      const user = await requireUser(db, args.sessionToken);
      const channel = await ownedChannel(db, user, args.id);
      const now = new Date();
      const checkedAt = now.toISOString();
      const label = PLATFORM_LABELS[channel.platform];
      const conn = await getConnection(db, channel.id);
      if (!conn) {
        const message = channel.connected === 1
          ? `This channel shows as Connected, but that label predates real platform sign-in — PostBoard holds no ${label} sign-in for it, so there is nothing to re-check. Use Connect and sign in with ${label} to verify it for real.`
          : `This channel has no ${label} sign-in stored, so there is nothing to check. Use Connect to sign in with ${label}.`;
        await db
          .collection(COLLECTIONS.channels)
          .doc(String(channel.id))
          .update({ connectionNote: `Checked ${pktStamp(now)}: no verified ${label} sign-in is stored for this channel.` });
        return { status: "no_connection", message, checkedAt };
      }
      try {
        const fresh = await freshAccessToken(db, conn);
        const profile = await fetchPlatformProfile(channel.platform, fresh.token);
        await db
          .collection(COLLECTIONS.channelConnections)
          .doc(String(channel.id))
          .update({
            verifiedAt: Timestamp.fromDate(now),
            accountId: profile.accountId,
            accountName: profile.name,
            accountAvatarUrl: profile.avatarUrl ?? fresh.conn.accountAvatarUrl,
            updatedAt: Timestamp.fromDate(now),
          });
        await db
          .collection(COLLECTIONS.channels)
          .doc(String(channel.id))
          .update({
            connected: 1,
            connectionNote: `Connection checked ${pktStamp(now)} — still signed in as ${profile.name}.`,
          });
        return {
          status: "verified",
          message: `Still connected — ${label} confirmed the sign-in for ${profile.name} at ${pktStamp(now)}.`,
          checkedAt,
        };
      } catch (e) {
        if (e instanceof TokenDead) {
          await deleteConnection(db, channel.id);
          await db
            .collection(COLLECTIONS.channels)
            .doc(String(channel.id))
            .update({
              connected: 0,
              connectionNote: `The ${label} sign-in expired or was revoked (found on ${pktStamp(now)}). Use Connect to sign in again.`,
            });
          return {
            status: "expired",
            message: `The ${label} sign-in for this channel has expired or was revoked, so the channel is now Not connected. Use Connect to sign in again.`,
            checkedAt,
          };
        }
        const reason = e instanceof Error ? e.message : "unknown error";
        return {
          status: "error",
          message: `Couldn't check the ${label} connection just now (${reason}). The saved sign-in was left as it was — try Refresh again in a moment.`,
          checkedAt,
        };
      }
    },
  }),

  requestChannelConnection: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const channel = await ownedChannel(db, user, args.id);
      // Legacy entry point, kept for compatibility. Real connecting now
      // happens through the platform's own OAuth sign-in (Connect →
      // startChannelOAuth); this records where to go instead of flipping
      // the channel to Connected on a guess.
      const label = PLATFORM_LABELS[channel.platform];
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.id))
        .update({
          connectionNote: `Use Connect and sign in with ${label} — PostBoard marks this channel Connected only when ${label} verifies the sign-in.`,
        });
      return okResponse;
    },
  }),

  recordChannelConnection: defineAction({
    request: z.object({ ...authField,
      channelId: z.number().int(),
      connected: z.boolean(),
      note: z.string().trim().max(300).default(""),
    }),
    handler: async (db, args): Promise<Ok> => {
      const row = await getDocById<ChannelDoc>(
        db,
        COLLECTIONS.channels,
        args.channelId,
      );
      if (!row) throw new Error("That channel no longer exists.");
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.channelId))
        .update({
          connected: args.connected ? 1 : 0,
          connectionNote: args.note ? args.note : null,
        });
      return okResponse;
    },
  }),

  updateChannelSchedule: defineAction({
    request: z.object({ ...authField,
      channelId: z.number().int(),
      timezone: z.string().trim().min(1).max(60).default(DEFAULT_TIMEZONE),
      goalPerWeek: z.number().int().min(1).max(50).nullable().default(null),
      days: z.array(scheduleDay).length(7),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.channelId);
      const days = [...args.days]
        .sort((a: z.infer<typeof scheduleDay>, b: z.infer<typeof scheduleDay>) => a.day - b.day)
        .map((d: z.infer<typeof scheduleDay>) => ({
          day: d.day,
          enabled: d.enabled,
          times: [...new Set(d.times)].sort(),
        }));
      const schedule: Schedule = {
        timezone: normalizeTimezone(args.timezone),
        goalPerWeek: args.goalPerWeek,
        days,
      };
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.channelId))
        .update({ scheduleJson: JSON.stringify(schedule) });
      return okResponse;
    },
  }),

  updateChannel: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      handle: z.string().trim().min(1).max(120),
      displayName: z.string().trim().max(120).default(""),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      await db
        .collection(COLLECTIONS.channels)
        .doc(String(args.id))
        .update({
          handle: args.handle,
          displayName: args.displayName || args.handle,
        });
      return okResponse;
    },
  }),

  removeChannel: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      await deleteConnection(db, args.id);
      await db.collection(COLLECTIONS.channels).doc(String(args.id)).delete();
      return okResponse;
    },
  }),

  uploadMedia: defineAction({
    request: z.object({ ...authField,
      dataBase64: z.string().min(1).max(140_000_000),
      mimeType: z.string().min(1).max(120),
      filename: z.string().max(200).default("media"),
    }),
    handler: async (db, args, env): Promise<{ blobKey: string; url: string | null }> => {
      const user = await requireUser(db, args.sessionToken);
      void user;
      // Vercel Blob replaces the Muse blob store. The store is private,
      // so the returned URL is the same-origin /api/media proxy for the
      // stored blob — never the raw blob URL, which would not load.
      // The blob key itself stays the raw blob URL, exactly what the
      // original stored as its blob key + URL pair.
      const bytes = b64ToBytes(args.dataBase64);
      const stored = await putMedia(env, bytes, args.mimeType);
      return { blobKey: stored.blobKey, url: blobUrl(stored.url) };
    },
  }),

  /** Mints a short-lived client token so the browser can upload a file
   * straight to Blob storage (see client/src/lib/directUpload.ts).
   * Files sent through uploadMedia travel as base64 JSON through this
   * serverless function, and Vercel rejects request bodies over
   * ~4.5 MB — a video never arrives. A direct upload has no such limit:
   * the token constrains the browser to one pathname, video/image
   * types and 200 MB, and expires after 15 minutes. */
  requestBlobUpload: defineAction({
    request: z.object({ ...authField,
      filename: z.string().max(200),
      mimeType: z.string().max(120),
    }),
    handler: async (db, args, env): Promise<{ pathname: string; token: string }> => {
      const user = await requireUser(db, args.sessionToken);
      void user;
      const rwToken = (env.BLOB_READ_WRITE_TOKEN ?? "").trim();
      if (!rwToken) {
        throw new Error(
          "Media uploads are not configured. Connect a Blob store to the Vercel project so BLOB_READ_WRITE_TOKEN is set (see README).",
        );
      }
      const safeName =
        args.filename.replace(/[^A-Za-z0-9._-]/g, "") || "media";
      const pathname = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
      const token = await generateClientTokenFromReadWriteToken({
        token: rwToken,
        pathname,
        maximumSizeInBytes: 200_000_000,
        allowedContentTypes: ["video/*", "image/*"],
        validUntil: Date.now() + 15 * 60 * 1000,
      });
      return { pathname, token };
    },
  }),

  addLibraryItem: defineAction({
    request: z.object({ ...authField,
      title: z.string().trim().min(1).max(300),
      mediaUrl: z.string().max(2000).default(""),
      mediaBlobKey: z.string().max(300).nullable().default(null),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
      source: z.string().max(200).default("Upload"),
    }),
    handler: async (db, args): Promise<{ item: LibraryOut }> => {
      const user = await requireUser(db, args.sessionToken);
      const id = await nextId(db, COLLECTIONS.libraryItems);
      const row: LibraryItemDoc = {
        id,
        userId: user.id,
        title: args.title,
        mediaUrl: args.mediaUrl,
        mediaBlobKey: args.mediaBlobKey,
        mediaMime: args.mediaMime,
        mediaName: args.mediaName,
        source: args.source,
        durationLabel: "",
        createdAt: Timestamp.now(),
      };
      await db.collection(COLLECTIONS.libraryItems).doc(String(id)).set(row);
      return { item: serLibrary(row) };
    },
  }),

  attachLibraryMedia: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      mediaBlobKey: z.string().min(1).max(300),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
    }),
    handler: async (db, args): Promise<{ item: LibraryOut }> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedLibrary(db, user, args.id);
      await db
        .collection(COLLECTIONS.libraryItems)
        .doc(String(args.id))
        .update({
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          mediaUrl: "",
        });
      const row = await getDocById<LibraryItemDoc>(
        db,
        COLLECTIONS.libraryItems,
        args.id,
      );
      if (!row) throw new Error("That library item no longer exists.");
      return { item: serLibrary(row) };
    },
  }),

  removeLibraryItem: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedLibrary(db, user, args.id);
      await db
        .collection(COLLECTIONS.libraryItems)
        .doc(String(args.id))
        .delete();
      return okResponse;
    },
  }),

  createPost: defineAction({
    request: z.object({ ...authField,
      title: z.string().trim().max(300).default(""),
      content: z.string().trim().min(1).max(10000),
      platformCaptions: z.string().max(20000).default(""),
      hashtags: z.string().trim().max(2000).default(""),
      mediaUrl: z.string().max(2000).default(""),
      mediaBlobKey: z.string().max(300).nullable().default(null),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
      thumbnailBlobKey: z.string().max(300).nullable().default(null),
      thumbnailMime: z.string().max(120).nullable().default(null),
      thumbnailName: z.string().max(200).nullable().default(null),
      linkUrl: z.string().max(2000).default(""),
      firstComment: z.string().trim().max(2000).default(""),
      libraryItemId: z.number().int().nullable().default(null),
      channelIds: z.array(z.number().int()).min(1).max(30),
      mode: z.enum(["draft", "queue", "schedule", "now"]),
      scheduledAt: z.string().nullable().default(null),
    }),
    handler: async (db, args, env): Promise<{ id: number }> => {
      const user = await requireUser(db, args.sessionToken);
      const channelRows = await channelsByIds(db, args.channelIds, user.id);
      if (channelRows.length === 0) {
        throw new Error("Pick at least one channel that still exists.");
      }
      let scheduledAt: Date | null = null;
      if (args.mode === "schedule") {
        if (!args.scheduledAt) throw new Error("Pick a date and time to schedule.");
        const d = new Date(args.scheduledAt);
        if (Number.isNaN(d.getTime())) throw new Error("That schedule time is not valid.");
        scheduledAt = d;
      } else if (args.mode === "queue") {
        // "Next Available": the next free posting slot across the chosen
        // channels' posting schedules. Null when no slot exists (plain queue).
        scheduledAt = await nextAvailableSlot(db, args.channelIds, undefined, user.id);
      }
      const status =
        args.mode === "now"
          ? "publishing"
          : args.mode === "schedule"
            ? "scheduled"
            : args.mode === "queue"
              ? "queued"
              : "draft";
      const now = Timestamp.now();
      const id = await nextId(db, COLLECTIONS.posts);
      const post: PostDoc = {
        id,
        userId: user.id,
        title: args.title,
        content: args.content,
        platformCaptions: args.platformCaptions,
        hashtags: args.hashtags,
        mediaUrl: args.mediaUrl,
        mediaBlobKey: args.mediaBlobKey,
        mediaMime: args.mediaMime,
        mediaName: args.mediaName,
        thumbnailBlobKey: args.thumbnailBlobKey,
        thumbnailMime: args.thumbnailMime,
        thumbnailName: args.thumbnailName,
        linkUrl: args.linkUrl,
        firstComment: args.firstComment,
        libraryItemId: args.libraryItemId,
        status,
        scheduledAt: scheduledAt ? Timestamp.fromDate(scheduledAt) : null,
        publishedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.collection(COLLECTIONS.posts).doc(String(id)).set(post);
      const targetStatus = args.mode === "now" ? "publishing" : "pending";
      for (const ch of channelRows) {
        const targetId = await nextId(db, COLLECTIONS.postTargets);
        const target: PostTargetDoc = {
          id: targetId,
          postId: id,
          channelId: ch.id,
          platform: ch.platform,
          handle: ch.displayName || ch.handle,
          status: targetStatus,
          externalUrl: null,
          views: null,
          note: null,
          error: null,
          publishedAt: null,
        };
        await db
          .collection(COLLECTIONS.postTargets)
          .doc(String(targetId))
          .set(target);
      }
      if (args.mode === "now") {
        await dispatchPublish(db, id, env);
      }
      return { id };
    },
  }),

  updatePost: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      title: z.string().trim().max(300).default(""),
      content: z.string().trim().min(1).max(10000),
      platformCaptions: z.string().max(20000).default(""),
      hashtags: z.string().trim().max(2000).default(""),
      mediaUrl: z.string().max(2000).default(""),
      mediaBlobKey: z.string().max(300).nullable().default(null),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
      thumbnailBlobKey: z.string().max(300).nullable().default(null),
      thumbnailMime: z.string().max(120).nullable().default(null),
      thumbnailName: z.string().max(200).nullable().default(null),
      linkUrl: z.string().max(2000).default(""),
      firstComment: z.string().trim().max(2000).default(""),
      channelIds: z.array(z.number().int()).min(1).max(30),
      mode: z.enum(["draft", "queue", "schedule"]),
      scheduledAt: z.string().nullable().default(null),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const post = await ownedPost(db, user, args.id);
      if (
        post.status === "publishing" ||
        post.status === "published" ||
        post.status === "partial"
      ) {
        throw new Error("This post has already gone out and can't be edited.");
      }
      let scheduledAt: Date | null = null;
      if (args.mode === "schedule") {
        if (!args.scheduledAt) throw new Error("Pick a date and time to schedule.");
        const d = new Date(args.scheduledAt);
        if (Number.isNaN(d.getTime())) throw new Error("That schedule time is not valid.");
        scheduledAt = d;
      } else if (args.mode === "queue") {
        scheduledAt = toDate(post.scheduledAt)
          ? toDate(post.scheduledAt)
          : await nextAvailableSlot(db, args.channelIds, args.id, user.id);
      }
      const channelRows = await channelsByIds(db, args.channelIds, user.id);
      if (channelRows.length === 0) {
        throw new Error("Pick at least one channel that still exists.");
      }
      await db
        .collection(COLLECTIONS.posts)
        .doc(String(args.id))
        .update({
          title: args.title,
          content: args.content,
          platformCaptions: args.platformCaptions,
          hashtags: args.hashtags,
          mediaUrl: args.mediaUrl,
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          thumbnailBlobKey: args.thumbnailBlobKey,
          thumbnailMime: args.thumbnailMime,
          thumbnailName: args.thumbnailName,
          linkUrl: args.linkUrl,
          firstComment: args.firstComment,
          status:
            args.mode === "schedule"
              ? "scheduled"
              : args.mode === "queue"
                ? "queued"
                : "draft",
          scheduledAt: scheduledAt ? Timestamp.fromDate(scheduledAt) : null,
          updatedAt: Timestamp.now(),
        });
      const oldTargets = await targetsOfPost(db, args.id);
      for (let i = 0; i < oldTargets.length; i += 400) {
        const batch = db.batch();
        for (const t of oldTargets.slice(i, i + 400)) {
          batch.delete(
            db.collection(COLLECTIONS.postTargets).doc(String(t.id)),
          );
        }
        await batch.commit();
      }
      for (const ch of channelRows) {
        const targetId = await nextId(db, COLLECTIONS.postTargets);
        const target: PostTargetDoc = {
          id: targetId,
          postId: args.id,
          channelId: ch.id,
          platform: ch.platform,
          handle: ch.displayName || ch.handle,
          status: "pending",
          externalUrl: null,
          views: null,
          note: null,
          error: null,
          publishedAt: null,
        };
        await db
          .collection(COLLECTIONS.postTargets)
          .doc(String(targetId))
          .set(target);
      }
      return okResponse;
    },
  }),

  deletePost: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedPost(db, user, args.id);
      const targets = await targetsOfPost(db, args.id);
      for (let i = 0; i < targets.length; i += 400) {
        const batch = db.batch();
        for (const t of targets.slice(i, i + 400)) {
          batch.delete(
            db.collection(COLLECTIONS.postTargets).doc(String(t.id)),
          );
        }
        await batch.commit();
      }
      await db.collection(COLLECTIONS.posts).doc(String(args.id)).delete();
      return okResponse;
    },
  }),

  publishPost: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args, env): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const post = await ownedPost(db, user, args.id);
      if (post.status === "publishing") {
        throw new Error("This post is already being published.");
      }
      if (post.status === "published") {
        throw new Error("This post is already published everywhere.");
      }
      const targets = await targetsOfPost(db, args.id);
      // Retry only what hasn't gone out; a fresh publish takes everything pending.
      for (const t of targets) {
        if (t.status === "pending" || t.status === "failed") {
          await db
            .collection(COLLECTIONS.postTargets)
            .doc(String(t.id))
            .update({ status: "publishing", error: null });
        }
      }
      await db
        .collection(COLLECTIONS.posts)
        .doc(String(args.id))
        .update({ status: "publishing", updatedAt: Timestamp.now() });
      await dispatchPublish(db, args.id, env);
      return okResponse;
    },
  }),

  publishDuePosts: defineAction({
    request: z.object({}),
    handler: async (db, _args, env): Promise<{ dispatched: number }> => {
      return publishDuePosts(db, env);
    },
  }),

  setTargetNote: defineAction({
    request: z.object({ ...authField,
      targetId: z.number().int(),
      note: z.string().trim().max(1000),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const tgt = await getDocById<PostTargetDoc>(
        db,
        COLLECTIONS.postTargets,
        args.targetId,
      );
      if (!tgt) throw new Error("That post no longer exists.");
      await ownedPost(db, user, tgt.postId);
      await db
        .collection(COLLECTIONS.postTargets)
        .doc(String(args.targetId))
        .update({ note: args.note ? args.note : null });
      return okResponse;
    },
  }),

  addPostTag: defineAction({
    request: z.object({ ...authField,
      postId: z.number().int(),
      tag: z.string().trim().min(1).max(60),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const post = await ownedPost(db, user, args.postId);
      const clean = `#${args.tag.replace(/^#+/, "").replace(/\s+/g, "")}`;
      const existing = post.hashtags
        .split(/\s+/)
        .map((t: string) => t.toLowerCase())
        .filter(Boolean);
      if (!existing.includes(clean.toLowerCase())) {
        await db
          .collection(COLLECTIONS.posts)
          .doc(String(args.postId))
          .update({
            hashtags: `${post.hashtags} ${clean}`.trim(),
            updatedAt: Timestamp.now(),
          });
      }
      return okResponse;
    },
  }),

  deleteAccount: defineAction({
    request: z.object({ ...authField }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const userPosts = await loadPosts(db, user.id);
      for (const p of userPosts) {
        const targets = await targetsOfPost(db, p.id);
        for (const t of targets) {
          await db.collection(COLLECTIONS.postTargets).doc(String(t.id)).delete();
        }
        await db.collection(COLLECTIONS.posts).doc(String(p.id)).delete();
      }
      for (const coll of [COLLECTIONS.channelConnections, COLLECTIONS.oauthStates, COLLECTIONS.channels, COLLECTIONS.groups, COLLECTIONS.libraryItems] as const) {
        const snap = await db.collection(coll).where("userId", "==", user.id).get();
        for (const d of snap.docs) await d.ref.delete();
      }
      const sessSnap = await db.collection(COLLECTIONS.sessions).where("userId", "==", user.id).get();
      for (const d of sessSnap.docs) await d.ref.delete();
      await db.collection(COLLECTIONS.users).doc(String(user.id)).delete();
      return okResponse;
    },
  }),

  suggestCaption: defineAction({
    request: z.object({ ...authField,
      title: z.string().trim().max(300).default(""),
      draft: z.string().trim().max(2000).default(""),
    }),
    handler: async (db, args, env): Promise<{ caption: string; hashtags: string }> => {
      const user = await requireUser(db, args.sessionToken);
      void user;
      // The Muse original drafts captions with Muse's built-in AI. This
      // standalone copy has no model of its own: if you set OPENAI_API_KEY
      // it uses your OpenAI account for the same job; otherwise it says so
      // honestly instead of faking a suggestion.
      const apiKey = env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "The AI Assistant isn't available right now, so no caption was generated — your text hasn't changed. You can keep writing it yourself, or try the AI Assistant again in a moment.",
        );
      }
      const prompt = [
        "Write a short, punchy social media caption for a short vertical video post, in the creator's own voice: curious, plain-spoken, no hype words like 'mind-blowing'.",
        args.title ? `Video title: ${args.title}` : "",
        args.draft ? `Draft so far: ${args.draft}` : "",
        'Also suggest 3-5 relevant hashtags. Reply with JSON only: {"caption": "...", "hashtags": "..."}',
      ]
        .filter(Boolean)
        .join("\n");
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" },
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error("The AI Assistant could not draft a caption just now. Please try again.");
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = data.choices?.[0]?.message?.content ?? "";
      let parsed: { caption?: unknown; hashtags?: unknown };
      try {
        parsed = JSON.parse(content) as { caption?: unknown; hashtags?: unknown };
      } catch {
        throw new Error("The AI Assistant could not draft a caption just now. Please try again.");
      }
      const caption = typeof parsed.caption === "string" ? parsed.caption.slice(0, 2000) : "";
      const hashtags = typeof parsed.hashtags === "string" ? parsed.hashtags.slice(0, 500) : "";
      if (!caption) throw new Error("The AI Assistant could not draft a caption just now. Please try again.");
      return { caption, hashtags };
    },
  }),

  recordPublishResult: defineAction({
    request: z.object({ ...authField,
      postId: z.number().int(),
      results: z
        .array(
          z.object({
            targetId: z.number().int(),
            status: z.enum(["published", "failed", "skipped"]),
            externalUrl: z.string().max(2000).nullable().default(null),
            views: z.number().int().nonnegative().nullable().default(null),
            error: z.string().max(1000).nullable().default(null),
          }),
        )
        .min(1)
        .max(30),
    }),
    handler: async (db, args): Promise<Ok> => {
      const now = new Date();
      for (const r of args.results as {
        targetId: number;
        status: "published" | "failed" | "skipped";
        externalUrl: string | null;
        views: number | null;
        error: string | null;
      }[]) {
        await db
          .collection(COLLECTIONS.postTargets)
          .doc(String(r.targetId))
          .update({
            status: r.status,
            externalUrl: r.externalUrl,
            views: r.views,
            error: r.error,
            publishedAt:
              r.status === "published" ? Timestamp.fromDate(now) : null,
          });
      }
      await settlePost(db, args.postId);
      return okResponse;
    },
  }),
};

/**
 * Runs one action by name with validated args — the single entry point the
 * /api/actions endpoint calls. Errors are thrown as plain Errors whose
 * message is safe to show the user, exactly like the original's actions.
 */
export async function runAction(
  name: string,
  rawArgs: unknown,
  env: PostBoardEnv,
): Promise<unknown> {
  const def = Actions[name];
  if (!def) throw new Error("Unknown action.");
  const parsed = def.request.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(first?.message ?? "That request was not valid.");
  }
  return def.handler(getDb(env), parsed.data, env);
}
