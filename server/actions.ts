// PostBoard server actions — standalone Vercel edition.
//
// A faithful port of the Muse original's actions: same action names, same
// request/response shapes, same rules (Google-only sign-in verified with
// Google, per-account data scoping, the owner's legacy-data claim, Next
// Available posting slots, honest Connected state). The differences are
// only where the Muse runtime itself provided something:
//   - database: Neon Postgres (DATABASE_URL) instead of the Muse database
//   - media: Vercel Blob instead of Muse blob storage
//   - Google client ID: GOOGLE_CLIENT_ID env var, or the value saved from
//     the login screen exactly as in the original
//   - publishing / connection checks / AI captions: see publish.ts and the
//     notes on those actions — no Muse agent exists here, and the code
//     says so instead of pretending.
import { put as blobPut } from "@vercel/blob";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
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
} from "../client/src/lib/actionTypes";
import { getDb, type Db } from "./db";
import { getGoogleClientId } from "./env";
import { dispatchPublish, publishDuePosts, settlePost } from "./publish";
import * as schema from "./schema";

const platformEnum = z.enum(schema.PLATFORMS);
const postStatusEnum = z.enum(schema.POST_STATUSES);
const targetStatusEnum = z.enum(schema.TARGET_STATUSES);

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

function defaultSchedule(): Schedule {
  return {
    timezone: "Karachi",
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
      timezone: typeof raw.timezone === "string" && raw.timezone ? raw.timezone : "Karachi",
      goalPerWeek: typeof raw.goalPerWeek === "number" ? raw.goalPerWeek : null,
      days,
    };
  } catch {
    return defaultSchedule();
  }
}

type GroupRow = typeof schema.groups.$inferSelect;
type ChannelRow = typeof schema.channels.$inferSelect;
type PostRow = typeof schema.posts.$inferSelect;
type TargetRow = typeof schema.postTargets.$inferSelect;
type LibraryRow = typeof schema.libraryItems.$inferSelect;
type UserRow = typeof schema.users.$inferSelect;

function serGroup(r: GroupRow): GroupOut {
  return { id: r.id, name: r.name, createdAt: r.createdAt.toISOString() };
}

/**
 * Media references are directly servable URLs in this deployment: uploads
 * live on Vercel Blob (full https URL) and the seeded library videos are
 * static files served from client/public/ ("/library/…"). Anything else is not a URL we can
 * serve, so it resolves to null — same contract as the original.
 */
function blobUrl(key: string | null): string | null {
  if (!key) return null;
  if (key.startsWith("https://") || key.startsWith("/")) return key;
  return null;
}

function serChannel(r: ChannelRow): ChannelOut {
  return {
    id: r.id,
    platform: r.platform,
    handle: r.handle,
    displayName: r.displayName,
    groupId: r.groupId ?? null,
    avatarBlobUrl: blobUrl(r.avatarBlobKey ?? null),
    connected: r.connected === 1,
    connectionNote: r.connectionNote ?? null,
    schedule: parseSchedule(r.scheduleJson ?? ""),
    createdAt: r.createdAt.toISOString(),
  };
}

function serTarget(r: TargetRow): TargetOut {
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
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
  };
}

function serPost(r: PostRow, targets: TargetRow[]): PostOut {
  return {
    id: r.id,
    title: r.title,
    content: r.content,
    hashtags: r.hashtags,
    mediaUrl: r.mediaUrl,
    mediaBlobUrl: blobUrl(r.mediaBlobKey),
    mediaMime: r.mediaMime,
    mediaName: r.mediaName,
    linkUrl: r.linkUrl,
    firstComment: r.firstComment,
    libraryItemId: r.libraryItemId,
    status: r.status,
    scheduledAt: r.scheduledAt ? r.scheduledAt.toISOString() : null,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    targets: targets.map(serTarget),
  };
}

function serLibrary(r: LibraryRow): LibraryOut {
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
    createdAt: r.createdAt.toISOString(),
  };
}

async function loadPosts(db: Db, userId: number): Promise<PostOut[]> {
  const rows = await db
    .select()
    .from(schema.posts)
    .where(eq(schema.posts.userId, userId))
    .orderBy(desc(schema.posts.id))
    .limit(200);
  const allTargets = rows.length
    ? await db
        .select()
        .from(schema.postTargets)
        .where(
          inArray(
            schema.postTargets.postId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(schema.postTargets.id))
    : [];
  const byPost = new Map<number, TargetRow[]>();
  for (const t of allTargets) {
    const list = byPost.get(t.postId) ?? [];
    list.push(t);
    byPost.set(t.postId, list);
  }
  return rows.map((r) => serPost(r, byPost.get(r.id) ?? []));
}

/**
 * The next free posting slot for a set of channels, in Asia/Karachi time.
 * Unions every selected channel's enabled slots, skips slots already taken
 * by queued/scheduled posts, and returns the earliest one after now.
 * (Ported unchanged from the original.)
 */
async function nextAvailableSlot(
  db: Db,
  channelIds: number[],
  excludePostId?: number,
  userId?: number,
): Promise<Date | null> {
  if (channelIds.length === 0) return null;
  const channelRows = await db
    .select()
    .from(schema.channels)
    .where(userId != null ? and(inArray(schema.channels.id, channelIds), eq(schema.channels.userId, userId)) : inArray(schema.channels.id, channelIds));
  const schedules = channelRows.map((c) => parseSchedule(c.scheduleJson ?? ""));
  const existing = await db
    .select()
    .from(schema.posts)
    .where(userId != null ? and(inArray(schema.posts.status, ["queued", "scheduled"]), eq(schema.posts.userId, userId)) : inArray(schema.posts.status, ["queued", "scheduled"]));
  const taken = new Set<number>();
  for (const p of existing) {
    if (excludePostId != null && p.id === excludePostId) continue;
    if (p.scheduledAt) taken.add(Math.floor(p.scheduledAt.getTime() / 60000));
  }
  const now = new Date();
  const pktParts = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  const todayStr = pktParts(now);
  const [ty = 1970, tm = 1, td = 1] = todayStr.split("-").map(Number);
  let best: Date | null = null;
  for (let offset = 0; offset <= 21; offset++) {
    const base = new Date(Date.UTC(ty, tm - 1, td + offset, 12, 0, 0));
    const weekday = base.getUTCDay();
    const y = base.getUTCFullYear();
    const mo = base.getUTCMonth();
    const da = base.getUTCDate();
    for (const sched of schedules) {
      const dayCfg = sched.days.find((d) => d.day === weekday);
      if (!dayCfg || !dayCfg.enabled) continue;
      for (const t of dayCfg.times) {
        const [hh = 0, mm = 0] = t.split(":").map(Number);
        // PKT is UTC+5 year-round.
        const candidate = new Date(Date.UTC(y, mo, da, hh - 5, mm));
        if (candidate.getTime() <= now.getTime() + 60_000) continue;
        if (taken.has(Math.floor(candidate.getTime() / 60000))) continue;
        if (!best || candidate.getTime() < best.getTime()) best = candidate;
      }
    }
    if (best && offset >= 1) break;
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

function serProfile(r: UserRow): Profile {
  return {
    id: r.id,
    email: r.email,
    googleName: r.googleName,
    displayName: r.displayName || r.googleName || r.email,
    avatarUrl: blobUrl(r.avatarBlobKey ?? null) ?? r.googleAvatarUrl ?? null,
    googleAvatarUrl: r.googleAvatarUrl ?? null,
    hasCustomAvatar: !!r.avatarBlobKey,
    createdAt: r.createdAt.toISOString(),
    lastLoginAt: r.lastLoginAt.toISOString(),
  };
}

async function resolveUser(db: Db, token: string | null | undefined): Promise<UserRow | null> {
  if (!token) return null;
  const hash = await sha256Hex(token);
  const srows = await db.select().from(schema.sessions).where(eq(schema.sessions.tokenHash, hash)).limit(1);
  const sess = srows[0];
  if (!sess) return null;
  if (sess.expiresAt.getTime() <= Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sess.id));
    return null;
  }
  const urows = await db.select().from(schema.users).where(eq(schema.users.id, sess.userId)).limit(1);
  return urows[0] ?? null;
}

async function requireUser(db: Db, token: string | null | undefined): Promise<UserRow> {
  const u = await resolveUser(db, token);
  if (!u) throw new Error("Please sign in with Google to continue.");
  return u;
}

/** Attach all pre-account (legacy, user_id NULL) data to the owner account. Only the owner email claims it. */
async function claimLegacy(db: Db, user: UserRow): Promise<void> {
  if (user.email !== OWNER_EMAIL) return;
  await db.update(schema.groups).set({ userId: user.id }).where(isNull(schema.groups.userId));
  await db.update(schema.channels).set({ userId: user.id }).where(isNull(schema.channels.userId));
  await db.update(schema.posts).set({ userId: user.id }).where(isNull(schema.posts.userId));
  await db.update(schema.libraryItems).set({ userId: user.id }).where(isNull(schema.libraryItems.userId));
}

async function ownedChannel(db: Db, user: UserRow, id: number): Promise<ChannelRow> {
  const rows = await db.select().from(schema.channels).where(eq(schema.channels.id, id)).limit(1);
  const row = rows[0];
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That channel no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await db.select().from(schema.channels).where(eq(schema.channels.id, id)).limit(1); if (!r2[0] || r2[0].userId !== user.id) throw new Error("That channel no longer exists."); return r2[0]; }
  return row;
}
async function ownedGroup(db: Db, user: UserRow, id: number): Promise<GroupRow> {
  const rows = await db.select().from(schema.groups).where(eq(schema.groups.id, id)).limit(1);
  const row = rows[0];
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That group no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await db.select().from(schema.groups).where(eq(schema.groups.id, id)).limit(1); if (!r2[0] || r2[0].userId !== user.id) throw new Error("That group no longer exists."); return r2[0]; }
  return row;
}
async function ownedPost(db: Db, user: UserRow, id: number): Promise<PostRow> {
  const rows = await db.select().from(schema.posts).where(eq(schema.posts.id, id)).limit(1);
  const row = rows[0];
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That post no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await db.select().from(schema.posts).where(eq(schema.posts.id, id)).limit(1); if (!r2[0] || r2[0].userId !== user.id) throw new Error("That post no longer exists."); return r2[0]; }
  return row;
}
async function ownedLibrary(db: Db, user: UserRow, id: number): Promise<LibraryRow> {
  const rows = await db.select().from(schema.libraryItems).where(eq(schema.libraryItems.id, id)).limit(1);
  const row = rows[0];
  if (!row || (row.userId != null && row.userId !== user.id)) throw new Error("That library item no longer exists.");
  if (row.userId == null) { await claimLegacy(db, user); const r2 = await db.select().from(schema.libraryItems).where(eq(schema.libraryItems.id, id)).limit(1); if (!r2[0] || r2[0].userId !== user.id) throw new Error("That library item no longer exists."); return r2[0]; }
  return row;
}

const okResponse: Ok = { ok: true };

interface ActionDef {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  request: z.ZodType<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (db: Db, args: any) => Promise<unknown>;
}

function defineAction(def: ActionDef): ActionDef {
  return def;
}

export const Actions: Record<string, ActionDef> = {
  getAuthConfig: defineAction({
    request: z.object({}),
    handler: async (db) => {
      return { googleClientId: await getGoogleClientId(db) };
    },
  }),

  setGoogleClientId: defineAction({
    request: z.object({ ...authField, clientId: z.string().trim().min(10).max(200).regex(/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/, "That doesn't look like a Google OAuth client ID (it ends in .apps.googleusercontent.com).") }),
    handler: async (db, args): Promise<Ok> => {
      const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, "google_client_id")).limit(1);
      const existing = rows[0]?.value?.trim();
      // When GOOGLE_CLIENT_ID is set as an env var it always wins, so a
      // saved value can only be changed by a signed-in user — same rule as
      // the original's "already set" case.
      if (existing || process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID) {
        await requireUser(db, args.sessionToken);
      }
      if (rows[0]) {
        await db.update(schema.settings).set({ value: args.clientId }).where(eq(schema.settings.key, "google_client_id"));
      } else {
        await db.insert(schema.settings).values({ key: "google_client_id", value: args.clientId });
      }
      return okResponse;
    },
  }),

  signInWithGoogle: defineAction({
    request: z.object({ ...authField, idToken: z.string().min(10).max(8192) }),
    handler: async (db, args): Promise<{ token: string; profile: Profile }> => {
      const clientId = await getGoogleClientId(db);
      if (!clientId) throw new Error("Google sign-in is not set up yet. Add the Google OAuth client ID first.");
      // Verify the ID token with Google: tokeninfo checks the signature and
      // returns the claims only for a genuine, unexpired Google token.
      let claims: Record<string, unknown>;
      try {
        const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(args.idToken)}`, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) throw new Error("invalid");
        claims = (await res.json()) as Record<string, unknown>;
      } catch {
        throw new Error("Google could not verify that sign-in. Please try again.");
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
      const existing = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
      let user = existing[0];
      if (!user) {
        const rows = await db.insert(schema.users).values({
          email,
          googleName,
          displayName: googleName,
          googleAvatarUrl: avatarUrl ? avatarUrl : null,
          lastLoginAt: now,
        }).returning();
        user = rows[0];
        if (!user) throw new Error("Could not create your account.");
      } else {
        await db.update(schema.users).set({
          googleName,
          googleAvatarUrl: avatarUrl ? avatarUrl : user.googleAvatarUrl,
          lastLoginAt: now,
        }).where(eq(schema.users.id, user.id));
        const r2 = await db.select().from(schema.users).where(eq(schema.users.id, user.id)).limit(1);
        user = r2[0] ?? user;
      }
      await claimLegacy(db, user);
      const token = randomToken();
      const hash = await sha256Hex(token);
      await db.insert(schema.sessions).values({
        tokenHash: hash,
        userId: user.id,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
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
        await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hash));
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
        await db.update(schema.users).set(patch).where(eq(schema.users.id, user.id));
      }
      const rows = await db.select().from(schema.users).where(eq(schema.users.id, user.id)).limit(1);
      const updated = rows[0] ?? user;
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
      const groupRows = await db
        .select()
        .from(schema.groups)
        .where(eq(schema.groups.userId, user.id))
        .orderBy(asc(schema.groups.id));
      const channelRows = await db
        .select()
        .from(schema.channels)
        .where(eq(schema.channels.userId, user.id))
        .orderBy(asc(schema.channels.id));
      const posts = await loadPosts(db, user.id);
      const libRows = await db
        .select()
        .from(schema.libraryItems)
        .where(eq(schema.libraryItems.userId, user.id))
        .orderBy(asc(schema.libraryItems.id));
      return {
        needsAuth: false,
        profile: serProfile(user),
        groups: groupRows.map(serGroup),
        channels: channelRows.map(serChannel),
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
      const rows = await db
        .insert(schema.groups)
        .values({ name: args.name, userId: user.id })
        .returning();
      const row = rows[0];
      if (!row) throw new Error("createGroup: insert returned no rows");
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
        .update(schema.groups)
        .set({ name: args.name })
        .where(eq(schema.groups.id, args.id));
      return okResponse;
    },
  }),

  deleteGroup: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedGroup(db, user, args.id);
      await db
        .update(schema.channels)
        .set({ groupId: null })
        .where(and(eq(schema.channels.groupId, args.id), eq(schema.channels.userId, user.id)));
      await db.delete(schema.groups).where(eq(schema.groups.id, args.id));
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
      const rows = await db
        .insert(schema.channels)
        .values({
          platform: args.platform,
          handle: args.handle,
          displayName: args.displayName || args.handle,
          groupId: args.groupId,
          userId: user.id,
          connected: args.connected ? 1 : 0,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error("addChannel: insert returned no rows");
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
        .update(schema.channels)
        .set({ groupId: args.groupId })
        .where(eq(schema.channels.id, args.id));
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
        .update(schema.channels)
        .set({ avatarBlobKey: args.blobKey })
        .where(eq(schema.channels.id, args.id));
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
          "Connecting needs a real check first — use Connect on the channel and PostBoard will verify the account before marking it connected.",
        );
      }
      await db
        .update(schema.channels)
        .set({ connected: 0, connectionNote: null })
        .where(eq(schema.channels.id, args.id));
      return okResponse;
    },
  }),

  requestChannelConnection: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const channel = await ownedChannel(db, user, args.id);
      // In the Muse original this starts a verification by the user's own
      // Muse agent, which holds the platform connections. This standalone
      // copy has no agent and no platform logins, so it cannot verify the
      // account — it records exactly that, honestly, instead of flipping
      // the channel to Connected on a guess.
      void channel;
      await db
        .update(schema.channels)
        .set({
          connected: 0,
          connectionNote:
            "Connection checks run through your Muse agent in the Muse version of PostBoard. This standalone copy holds no platform logins, so it can't verify this account — it stays Not connected here.",
        })
        .where(eq(schema.channels.id, args.id));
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
      const rows = await db
        .select()
        .from(schema.channels)
        .where(eq(schema.channels.id, args.channelId))
        .limit(1);
      if (!rows[0]) throw new Error("That channel no longer exists.");
      await db
        .update(schema.channels)
        .set({
          connected: args.connected ? 1 : 0,
          connectionNote: args.note ? args.note : null,
        })
        .where(eq(schema.channels.id, args.channelId));
      return okResponse;
    },
  }),

  updateChannelSchedule: defineAction({
    request: z.object({ ...authField,
      channelId: z.number().int(),
      timezone: z.string().trim().min(1).max(60).default("Karachi"),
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
        timezone: args.timezone,
        goalPerWeek: args.goalPerWeek,
        days,
      };
      await db
        .update(schema.channels)
        .set({ scheduleJson: JSON.stringify(schedule) })
        .where(eq(schema.channels.id, args.channelId));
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
        .update(schema.channels)
        .set({
          handle: args.handle,
          displayName: args.displayName || args.handle,
        })
        .where(eq(schema.channels.id, args.id));
      return okResponse;
    },
  }),

  removeChannel: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedChannel(db, user, args.id);
      await db
        .delete(schema.channels)
        .where(eq(schema.channels.id, args.id));
      return okResponse;
    },
  }),

  uploadMedia: defineAction({
    request: z.object({ ...authField,
      dataBase64: z.string().min(1).max(140_000_000),
      mimeType: z.string().min(1).max(120),
      filename: z.string().max(200).default("media"),
    }),
    handler: async (db, args): Promise<{ blobKey: string; url: string | null }> => {
      const user = await requireUser(db, args.sessionToken);
      void user;
      // Vercel Blob replaces the Muse blob store; the returned public URL
      // is stored as the media reference, exactly what the original stored
      // as its blob key + URL pair.
      const key = `media/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const bytes = b64ToBytes(args.dataBase64);
      const blob = await blobPut(key, bytes, {
        access: "public",
        contentType: args.mimeType,
      });
      return { blobKey: blob.url, url: blob.url };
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
      const rows = await db
        .insert(schema.libraryItems)
        .values({
          userId: user.id,
          title: args.title,
          mediaUrl: args.mediaUrl,
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          source: args.source,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error("addLibraryItem: insert returned no rows");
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
        .update(schema.libraryItems)
        .set({
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          mediaUrl: "",
        })
        .where(eq(schema.libraryItems.id, args.id));
      const rows = await db
        .select()
        .from(schema.libraryItems)
        .where(eq(schema.libraryItems.id, args.id))
        .limit(1);
      const row = rows[0];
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
        .delete(schema.libraryItems)
        .where(eq(schema.libraryItems.id, args.id));
      return okResponse;
    },
  }),

  createPost: defineAction({
    request: z.object({ ...authField,
      title: z.string().trim().max(300).default(""),
      content: z.string().trim().min(1).max(10000),
      hashtags: z.string().trim().max(2000).default(""),
      mediaUrl: z.string().max(2000).default(""),
      mediaBlobKey: z.string().max(300).nullable().default(null),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
      linkUrl: z.string().max(2000).default(""),
      firstComment: z.string().trim().max(2000).default(""),
      libraryItemId: z.number().int().nullable().default(null),
      channelIds: z.array(z.number().int()).min(1).max(30),
      mode: z.enum(["draft", "queue", "schedule", "now"]),
      scheduledAt: z.string().nullable().default(null),
    }),
    handler: async (db, args): Promise<{ id: number }> => {
      const user = await requireUser(db, args.sessionToken);
      const channelRows = await db
        .select()
        .from(schema.channels)
        .where(and(inArray(schema.channels.id, args.channelIds), eq(schema.channels.userId, user.id)));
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
      const rows = await db
        .insert(schema.posts)
        .values({
          userId: user.id,
          title: args.title,
          content: args.content,
          hashtags: args.hashtags,
          mediaUrl: args.mediaUrl,
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          linkUrl: args.linkUrl,
          firstComment: args.firstComment,
          libraryItemId: args.libraryItemId,
          status,
          scheduledAt,
        })
        .returning({ id: schema.posts.id });
      const inserted = rows[0];
      if (!inserted) throw new Error("createPost: insert returned no rows");
      const targetStatus = args.mode === "now" ? "publishing" : "pending";
      for (const ch of channelRows) {
        await db.insert(schema.postTargets).values({
          postId: inserted.id,
          channelId: ch.id,
          platform: ch.platform,
          handle: ch.displayName || ch.handle,
          status: targetStatus,
        });
      }
      if (args.mode === "now") {
        await dispatchPublish(db, inserted.id);
      }
      return { id: inserted.id };
    },
  }),

  updatePost: defineAction({
    request: z.object({ ...authField,
      id: z.number().int(),
      title: z.string().trim().max(300).default(""),
      content: z.string().trim().min(1).max(10000),
      hashtags: z.string().trim().max(2000).default(""),
      mediaUrl: z.string().max(2000).default(""),
      mediaBlobKey: z.string().max(300).nullable().default(null),
      mediaMime: z.string().max(120).nullable().default(null),
      mediaName: z.string().max(200).nullable().default(null),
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
        scheduledAt = post.scheduledAt
          ? post.scheduledAt
          : await nextAvailableSlot(db, args.channelIds, args.id, user.id);
      }
      const channelRows = await db
        .select()
        .from(schema.channels)
        .where(and(inArray(schema.channels.id, args.channelIds), eq(schema.channels.userId, user.id)));
      if (channelRows.length === 0) {
        throw new Error("Pick at least one channel that still exists.");
      }
      await db
        .update(schema.posts)
        .set({
          title: args.title,
          content: args.content,
          hashtags: args.hashtags,
          mediaUrl: args.mediaUrl,
          mediaBlobKey: args.mediaBlobKey,
          mediaMime: args.mediaMime,
          mediaName: args.mediaName,
          linkUrl: args.linkUrl,
          firstComment: args.firstComment,
          status:
            args.mode === "schedule"
              ? "scheduled"
              : args.mode === "queue"
                ? "queued"
                : "draft",
          scheduledAt,
          updatedAt: new Date(),
        })
        .where(eq(schema.posts.id, args.id));
      await db
        .delete(schema.postTargets)
        .where(eq(schema.postTargets.postId, args.id));
      for (const ch of channelRows) {
        await db.insert(schema.postTargets).values({
          postId: args.id,
          channelId: ch.id,
          platform: ch.platform,
          handle: ch.displayName || ch.handle,
          status: "pending",
        });
      }
      return okResponse;
    },
  }),

  deletePost: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      await ownedPost(db, user, args.id);
      await db
        .delete(schema.postTargets)
        .where(eq(schema.postTargets.postId, args.id));
      await db.delete(schema.posts).where(eq(schema.posts.id, args.id));
      return okResponse;
    },
  }),

  publishPost: defineAction({
    request: z.object({ ...authField, id: z.number().int() }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const post = await ownedPost(db, user, args.id);
      if (post.status === "publishing") {
        throw new Error("This post is already being published.");
      }
      if (post.status === "published") {
        throw new Error("This post is already published everywhere.");
      }
      const targets = await db
        .select()
        .from(schema.postTargets)
        .where(eq(schema.postTargets.postId, args.id));
      // Retry only what hasn't gone out; a fresh publish takes everything pending.
      for (const t of targets) {
        if (t.status === "pending" || t.status === "failed") {
          await db
            .update(schema.postTargets)
            .set({ status: "publishing", error: null })
            .where(eq(schema.postTargets.id, t.id));
        }
      }
      await db
        .update(schema.posts)
        .set({ status: "publishing", updatedAt: new Date() })
        .where(eq(schema.posts.id, args.id));
      await dispatchPublish(db, args.id);
      return okResponse;
    },
  }),

  publishDuePosts: defineAction({
    request: z.object({}),
    handler: async (db): Promise<{ dispatched: number }> => {
      return publishDuePosts(db);
    },
  }),

  setTargetNote: defineAction({
    request: z.object({ ...authField,
      targetId: z.number().int(),
      note: z.string().trim().max(1000),
    }),
    handler: async (db, args): Promise<Ok> => {
      const user = await requireUser(db, args.sessionToken);
      const trows = await db.select().from(schema.postTargets).where(eq(schema.postTargets.id, args.targetId)).limit(1);
      const tgt = trows[0];
      if (!tgt) throw new Error("That post no longer exists.");
      await ownedPost(db, user, tgt.postId);
      await db
        .update(schema.postTargets)
        .set({ note: args.note ? args.note : null })
        .where(eq(schema.postTargets.id, args.targetId));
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
          .update(schema.posts)
          .set({
            hashtags: `${post.hashtags} ${clean}`.trim(),
            updatedAt: new Date(),
          })
          .where(eq(schema.posts.id, args.postId));
      }
      return okResponse;
    },
  }),

  suggestCaption: defineAction({
    request: z.object({ ...authField,
      title: z.string().trim().max(300).default(""),
      draft: z.string().trim().max(2000).default(""),
    }),
    handler: async (db, args): Promise<{ caption: string; hashtags: string }> => {
      const user = await requireUser(db, args.sessionToken);
      void user;
      // The Muse original drafts captions with Muse's built-in AI. This
      // standalone copy has no model of its own: if you set OPENAI_API_KEY
      // it uses your OpenAI account for the same job; otherwise it says so
      // honestly instead of faking a suggestion.
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "The AI Assistant needs an AI key in this standalone copy — add OPENAI_API_KEY in the Vercel project's Environment Variables to switch it on.",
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
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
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
          .update(schema.postTargets)
          .set({
            status: r.status,
            externalUrl: r.externalUrl,
            views: r.views,
            error: r.error,
            publishedAt: r.status === "published" ? now : null,
          })
          .where(eq(schema.postTargets.id, r.targetId));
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
): Promise<unknown> {
  const def = Actions[name];
  if (!def) throw new Error("Unknown action.");
  const parsed = def.request.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(first?.message ?? "That request was not valid.");
  }
  return def.handler(getDb(), parsed.data);
}
