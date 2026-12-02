// Real platform sign-in (OAuth 2.0) — standalone Vercel edition.
//
// The Firestore twin of the Muse original's OAuth engine, for the
// platforms the owner actually has accounts on: YouTube (Google OAuth
// with the YouTube upload scope) and the Meta platforms — Instagram
// (Instagram Login API), Facebook (Facebook Login) and Threads
// (Threads API). LinkedIn, TikTok and X are not wired here: their
// channels are added by name and stay Not connected, honestly.
//
// Flow: the owner creates one developer app per platform (the app's
// Connect dialog shows the exact console steps, redirect URI and
// scopes), and saves its Client ID + Secret — stored in the settings
// collection, server-side only; the secret is never returned to the
// client. Connect then runs the platform's real OAuth handshake:
// startChannelOAuth builds the authorize URL, the platform redirects
// to /api/oauth/callback with a code, the callback (or the
// completeChannelOAuth action) exchanges it, reads the account's real
// name and picture from the platform, stores the tokens in the
// channel_connections collection, and only then marks the channel
// Connected. Refresh re-checks the stored token against the platform
// (renewing it first when needed); Disconnect revokes it where the
// platform offers revocation and deletes the stored sign-in. No
// passwords are ever asked for or stored, and no connection state is
// ever invented.
import { Timestamp, nextId, toDate, type Db } from "./db.js";
import type { PostBoardEnv } from "./env.js";
import { putMedia } from "./storage.js";
import {
  COLLECTIONS,
  type ChannelConnectionDoc,
  type ChannelDoc,
  type OAuthStateDoc,
  type Platform,
} from "./schema.js";

export const PLATFORM_LABELS: Record<Platform, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  threads: "Threads",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  tiktok: "TikTok",
  x: "X",
};

/** Real OAuth sign-in is built for YouTube and the Meta platforms. */
export const OAUTH_ENABLED: Platform[] = [
  "youtube",
  "instagram",
  "facebook",
  "threads",
];

interface PlatformOAuthDef {
  label: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
}

const PLATFORM_OAUTH: Partial<Record<Platform, PlatformOAuthDef>> = {
  youtube: {
    label: "YouTube",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
    ],
  },
  instagram: {
    label: "Instagram",
    authorizeUrl: "https://www.instagram.com/oauth/authorize",
    tokenUrl: "https://api.instagram.com/oauth/access_token",
    scopes: ["instagram_business_basic", "instagram_business_content_publish"],
  },
  threads: {
    label: "Threads",
    authorizeUrl: "https://threads.net/oauth/authorize",
    tokenUrl: "https://graph.threads.net/oauth/access_token",
    scopes: ["threads_basic", "threads_content_publish"],
  },
  facebook: {
    label: "Facebook",
    authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    scopes: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
    ],
  },
};

export function oauthDef(platform: Platform): PlatformOAuthDef {
  const def = PLATFORM_OAUTH[platform];
  if (!def) {
    throw new Error(
      `Real sign-in for ${PLATFORM_LABELS[platform]} isn't built into PostBoard yet — only YouTube, Instagram, Facebook and Threads connect for real right now.`,
    );
  }
  return def;
}

/** The stored sign-in is dead (revoked / expired beyond refresh). */
export class TokenDead extends Error {}

export function pktStamp(d: Date): string {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Karachi",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(d) + " PKT"
  );
}

export function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ---------------- settings (developer-app credentials) ---------------- */

export async function getSetting(db: Db, key: string): Promise<string> {
  const snap = await db.collection(COLLECTIONS.settings).doc(key).get();
  if (!snap.exists) return "";
  return String((snap.data() as { value?: unknown }).value ?? "").trim();
}

export async function setSetting(
  db: Db,
  key: string,
  value: string,
): Promise<void> {
  await db
    .collection(COLLECTIONS.settings)
    .doc(key)
    .set({ key, value }, { merge: true });
}

export async function deleteSetting(db: Db, key: string): Promise<void> {
  await db.collection(COLLECTIONS.settings).doc(key).delete();
}

export interface PlatformAppCreds {
  clientId: string;
  clientSecret: string;
}

export async function getPlatformAppCreds(
  db: Db,
  platform: Platform,
): Promise<PlatformAppCreds | null> {
  const clientId = await getSetting(db, `oauth_${platform}_client_id`);
  const clientSecret = await getSetting(db, `oauth_${platform}_client_secret`);
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/* ---------------- HTTP helpers ---------------- */

interface HttpResult {
  ok: boolean;
  status: number;
  json: Record<string, unknown>;
}

async function httpForm(
  url: string,
  params: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<HttpResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

async function httpGetJson(
  url: string,
  headers: Record<string, string> = {},
): Promise<HttpResult> {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

export function tokenSetError(json: Record<string, unknown>): string {
  if (typeof json.error === "string") return json.error;
  const e = json.error as { message?: unknown } | undefined;
  if (e && typeof e.message === "string") return e.message;
  if (typeof json.error_description === "string") return json.error_description;
  return "unknown error";
}

interface TokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number | null;
  scope: string;
}

function tokenSetFrom(
  json: Record<string, unknown>,
  fallbackScope: string,
): TokenSet {
  const accessToken =
    typeof json.access_token === "string" ? json.access_token : "";
  if (!accessToken) throw new Error(tokenSetError(json));
  return {
    accessToken,
    refreshToken:
      typeof json.refresh_token === "string" ? json.refresh_token : null,
    expiresIn: typeof json.expires_in === "number" ? json.expires_in : null,
    scope: typeof json.scope === "string" ? json.scope : fallbackScope,
  };
}

/* ---------------- token exchange / refresh ---------------- */

export async function exchangeOAuthCode(
  platform: Platform,
  creds: PlatformAppCreds,
  code: string,
  redirectUri: string,
): Promise<TokenSet> {
  const def = oauthDef(platform);
  const scopeStr = def.scopes.join(" ");
  if (platform === "instagram" || platform === "threads") {
    const r = await httpForm(def.tokenUrl, {
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    });
    if (!r.ok)
      throw new TokenDead(
        `${def.label} rejected the sign-in code (${tokenSetError(r.json)}).`,
      );
    const short = tokenSetFrom(r.json, scopeStr);
    // Swap the short-lived token (1 hour) for the long-lived one (~60 days).
    const host =
      platform === "instagram" ? "graph.instagram.com" : "graph.threads.net";
    const grant = platform === "instagram" ? "ig_exchange_token" : "th_exchange_token";
    const long = await httpGetJson(
      `https://${host}/access_token?grant_type=${grant}&client_secret=${encodeURIComponent(creds.clientSecret)}&access_token=${encodeURIComponent(short.accessToken)}`,
    );
    if (!long.ok)
      throw new TokenDead(
        `${def.label} could not extend the sign-in (${tokenSetError(long.json)}).`,
      );
    return tokenSetFrom(long.json, scopeStr);
  }
  const r = await httpForm(def.tokenUrl, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
  });
  if (!r.ok)
    throw new TokenDead(
      `${def.label} rejected the sign-in code (${tokenSetError(r.json)}).`,
    );
  let tokens = tokenSetFrom(r.json, scopeStr);
  if (platform === "facebook") {
    // Swap the short-lived user token for a long-lived one (~60 days).
    const long = await httpGetJson(
      `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(creds.clientId)}&client_secret=${encodeURIComponent(creds.clientSecret)}&fb_exchange_token=${encodeURIComponent(tokens.accessToken)}`,
    );
    if (long.ok) tokens = tokenSetFrom(long.json, scopeStr);
  }
  return tokens;
}

export async function refreshOAuthTokens(
  platform: Platform,
  creds: PlatformAppCreds,
  conn: ChannelConnectionDoc,
): Promise<TokenSet> {
  const def = oauthDef(platform);
  const scopeStr = def.scopes.join(" ");
  if (platform === "instagram" || platform === "threads") {
    const host =
      platform === "instagram" ? "graph.instagram.com" : "graph.threads.net";
    const grant = platform === "instagram" ? "ig_refresh_token" : "th_refresh_token";
    const r = await httpGetJson(
      `https://${host}/refresh_access_token?grant_type=${grant}&access_token=${encodeURIComponent(conn.accessToken)}`,
    );
    if (!r.ok)
      throw new TokenDead(
        `${def.label} refused to refresh the sign-in (${tokenSetError(r.json)}).`,
      );
    return tokenSetFrom(r.json, scopeStr);
  }
  if (platform === "facebook") {
    // Do NOT exchange the stored token: it is the Page access token,
    // and fb_exchange_token only works on user tokens — calling it
    // on a Page token fails, which used to break Facebook publishing
    // as soon as the stored expiry arrived. A Page token derived
    // from a long-lived user token does not expire, so there is
    // nothing to renew: return the stored token unchanged, and
    // freshAccessToken keeps the stored expiry as-is (expiresIn
    // null). If the Page token itself is ever revoked, the next
    // publish fails with code 190 and the channel needs a reconnect.
    return {
      accessToken: conn.accessToken,
      refreshToken: conn.refreshToken,
      expiresIn: null,
      scope: conn.scope || scopeStr,
    };
  }
  // YouTube (Google): refresh_token grant.
  if (!conn.refreshToken) {
    throw new TokenDead(
      "YouTube gave no refresh token, so this sign-in can't be renewed.",
    );
  }
  const r = await httpForm(def.tokenUrl, {
    grant_type: "refresh_token",
    refresh_token: conn.refreshToken,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
  });
  if (!r.ok)
    throw new TokenDead(
      `YouTube refused to refresh the sign-in (${tokenSetError(r.json)}).`,
    );
  const tokens = tokenSetFrom(r.json, scopeStr);
  if (!tokens.refreshToken) tokens.refreshToken = conn.refreshToken;
  return tokens;
}

/* ---------------- platform profiles ---------------- */

export interface PlatformProfile {
  accountId: string;
  name: string;
  avatarUrl: string | null;
  /** Facebook Pages: publishing needs the Page's own token. */
  publishToken: string | null;
}

export async function fetchPlatformProfile(
  platform: Platform,
  accessToken: string,
): Promise<PlatformProfile> {
  const auth = { authorization: `Bearer ${accessToken}` };
  const dead = (label: string) =>
    new TokenDead(`${label} says this sign-in is no longer valid.`);
  switch (platform) {
    case "youtube": {
      const r = await httpGetJson(
        "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
        auth,
      );
      if (r.status === 401 || r.status === 403) throw dead("YouTube");
      if (!r.ok)
        throw new Error(`YouTube could not be reached (${tokenSetError(r.json)}).`);
      const items = Array.isArray(r.json.items) ? r.json.items : [];
      const first = items[0] as
        | {
            id?: unknown;
            snippet?: {
              title?: unknown;
              thumbnails?: { default?: { url?: unknown }; high?: { url?: unknown } };
            };
          }
        | undefined;
      if (!first || typeof first.id !== "string") {
        throw new Error(
          "That Google account has no YouTube channel, so there is nothing to connect. Create the channel on YouTube first, then connect again.",
        );
      }
      const snip = first.snippet ?? {};
      const avatar = snip.thumbnails?.high?.url ?? snip.thumbnails?.default?.url;
      return {
        accountId: first.id,
        name:
          typeof snip.title === "string" && snip.title
            ? snip.title
            : "YouTube channel",
        avatarUrl: typeof avatar === "string" ? avatar : null,
        publishToken: null,
      };
    }
    case "facebook": {
      const pages = await httpGetJson(
        "https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,picture{url}",
        auth,
      );
      if (pages.status === 401) throw dead("Facebook");
      if (pages.ok) {
        const data = Array.isArray(pages.json.data) ? pages.json.data : [];
        const page = data[0] as
          | {
              id?: unknown;
              name?: unknown;
              access_token?: unknown;
              picture?: { data?: { url?: unknown } };
            }
          | undefined;
        if (page && typeof page.id === "string" && typeof page.access_token === "string") {
          return {
            accountId: page.id,
            name:
              typeof page.name === "string" && page.name
                ? page.name
                : "Facebook Page",
            avatarUrl:
              typeof page.picture?.data?.url === "string"
                ? page.picture.data.url
                : null,
            publishToken: page.access_token,
          };
        }
      }
      const me = await httpGetJson(
        "https://graph.facebook.com/v21.0/me?fields=id,name,picture{url}",
        auth,
      );
      if (me.status === 401) throw dead("Facebook");
      if (!me.ok || typeof me.json.id !== "string") {
        throw new Error(`Facebook could not be reached (${tokenSetError(me.json)}).`);
      }
      const pic = (me.json.picture as { data?: { url?: unknown } } | undefined)
        ?.data?.url;
      return {
        accountId: me.json.id,
        name:
          typeof me.json.name === "string" && me.json.name
            ? me.json.name
            : "Facebook account",
        avatarUrl: typeof pic === "string" ? pic : null,
        publishToken: null,
      };
    }
    case "instagram": {
      const r = await httpGetJson(
        "https://graph.instagram.com/me?fields=id,username,name,profile_picture_url",
        auth,
      );
      if (r.status === 401 || r.status === 400) throw dead("Instagram");
      if (!r.ok || typeof r.json.id !== "string") {
        throw new Error(`Instagram could not be reached (${tokenSetError(r.json)}).`);
      }
      const uname = typeof r.json.username === "string" ? r.json.username : "";
      return {
        accountId: r.json.id,
        name: uname
          ? `@${uname}`
          : typeof r.json.name === "string" && r.json.name
            ? r.json.name
            : "Instagram account",
        avatarUrl:
          typeof r.json.profile_picture_url === "string"
            ? r.json.profile_picture_url
            : null,
        publishToken: null,
      };
    }
    case "threads": {
      const r = await httpGetJson(
        "https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url",
        auth,
      );
      if (r.status === 401 || r.status === 400) throw dead("Threads");
      if (!r.ok || typeof r.json.id !== "string") {
        throw new Error(`Threads could not be reached (${tokenSetError(r.json)}).`);
      }
      const uname = typeof r.json.username === "string" ? r.json.username : "";
      return {
        accountId: r.json.id,
        name: uname ? `@${uname}` : "Threads profile",
        avatarUrl:
          typeof r.json.threads_profile_picture_url === "string"
            ? r.json.threads_profile_picture_url
            : null,
        publishToken: null,
      };
    }
    default:
      throw new Error(
        `Real sign-in for ${PLATFORM_LABELS[platform]} isn't built into PostBoard yet.`,
      );
  }
}

/** Best-effort token revocation at the platform when disconnecting. */
export async function revokePlatformToken(
  platform: Platform,
  accessToken: string,
): Promise<void> {
  try {
    if (platform === "youtube") {
      await httpForm("https://oauth2.googleapis.com/revoke", {
        token: accessToken,
      });
    } else if (platform === "facebook") {
      await fetch(
        `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(accessToken)}`,
        { method: "DELETE", signal: AbortSignal.timeout(15_000) },
      );
    }
    // Instagram and Threads offer no revoke endpoint — deleting the
    // stored token here is the whole disconnect on our side, and the
    // user can also remove PostBoard from the platform's own settings.
  } catch {
    // Revocation is best-effort: the stored token is deleted regardless.
  }
}

/* ---------------- stored connections ---------------- */

export async function getConnection(
  db: Db,
  channelId: number,
): Promise<ChannelConnectionDoc | null> {
  const snap = await db
    .collection(COLLECTIONS.channelConnections)
    .doc(String(channelId))
    .get();
  return snap.exists ? (snap.data() as ChannelConnectionDoc) : null;
}

export async function connectionsForUser(
  db: Db,
  userId: number,
): Promise<Map<number, ChannelConnectionDoc>> {
  const snap = await db
    .collection(COLLECTIONS.channelConnections)
    .where("userId", "==", userId)
    .get();
  const map = new Map<number, ChannelConnectionDoc>();
  for (const d of snap.docs) {
    const c = d.data() as ChannelConnectionDoc;
    map.set(c.channelId, c);
  }
  return map;
}

export async function deleteConnection(db: Db, channelId: number): Promise<void> {
  await db
    .collection(COLLECTIONS.channelConnections)
    .doc(String(channelId))
    .delete();
}

/** Returns a usable access token for a stored connection, refreshing it
 * first when it is expired or about to expire. Persists any rotation. */
export async function freshAccessToken(
  db: Db,
  conn: ChannelConnectionDoc,
): Promise<{ token: string; conn: ChannelConnectionDoc }> {
  const expMs = toDate(conn.expiresAt)?.getTime() ?? null;
  if (expMs === null || expMs - Date.now() > 5 * 60_000) {
    return { token: conn.accessToken, conn };
  }
  const creds = await getPlatformAppCreds(db, conn.platform);
  if (!creds) {
    throw new Error(
      `The ${PLATFORM_LABELS[conn.platform]} app details were removed, so PostBoard can't renew this sign-in. Add them again under Connect, then reconnect the channel.`,
    );
  }
  const tokens = await refreshOAuthTokens(conn.platform, creds, conn);
  const patch = {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? conn.refreshToken,
    scope: tokens.scope || conn.scope,
    expiresAt: tokens.expiresIn
      ? Timestamp.fromDate(new Date(Date.now() + tokens.expiresIn * 1000))
      : conn.expiresAt,
    updatedAt: Timestamp.now(),
  };
  await db
    .collection(COLLECTIONS.channelConnections)
    .doc(String(conn.channelId))
    .update(patch);
  return { token: tokens.accessToken, conn: { ...conn, ...patch } };
}

/** Disconnects a channel for real: revokes the platform token where the
 * platform supports it, deletes the stored sign-in, clears the flag. */
export async function disconnectChannelInternal(
  db: Db,
  channelId: number,
): Promise<void> {
  const conn = await getConnection(db, channelId);
  if (conn) {
    await revokePlatformToken(conn.platform, conn.accessToken);
    await deleteConnection(db, channelId);
  }
  await db
    .collection(COLLECTIONS.channels)
    .doc(String(channelId))
    .update({ connected: 0, connectionNote: null });
}

/* ---------------- the handshake ---------------- */

/** Builds the platform's authorize URL and stores the handshake state. */
export async function buildAuthorizeUrl(
  db: Db,
  args: {
    userId: number;
    platform: Platform;
    channelId: number | null;
    groupId: number | null;
    redirectUri: string;
  },
): Promise<string> {
  const def = oauthDef(args.platform);
  const creds = await getPlatformAppCreds(db, args.platform);
  if (!creds) {
    throw new Error(
      `The ${def.label} developer app isn't saved in PostBoard yet. Open Connect, pick ${def.label}, and follow the setup steps there — you create the app in ${def.label}'s developer console once, paste its Client ID and Secret, and then this sign-in works.`,
    );
  }
  const state = randomToken() + randomToken();
  const stateDoc: OAuthStateDoc = {
    state,
    userId: args.userId,
    platform: args.platform,
    channelId: args.channelId,
    groupId: args.groupId,
    redirectUri: args.redirectUri,
    codeVerifier: null,
    createdAt: Timestamp.now(),
    expiresAt: Timestamp.fromDate(new Date(Date.now() + 10 * 60_000)),
  };
  await db
    .collection(COLLECTIONS.oauthStates)
    .doc(state)
    .set(stateDoc);
  const q = new URLSearchParams();
  q.set("response_type", "code");
  q.set("client_id", creds.clientId);
  q.set("redirect_uri", args.redirectUri);
  q.set("state", state);
  q.set(
    "scope",
    args.platform === "youtube"
      ? def.scopes.join(" ")
      : def.scopes.join(","),
  );
  if (args.platform === "youtube") {
    q.set("access_type", "offline");
    q.set("prompt", "consent");
    q.set("include_granted_scopes", "true");
  }
  if (args.platform === "instagram") {
    q.set("force_authentication", "1");
  }
  return `${def.authorizeUrl}?${q.toString()}`;
}

/** Downloads the platform avatar into Blob storage so the channel shows
 * its real picture. Best-effort — a failed download keeps the old DP. */
async function storePlatformAvatar(
  env: PostBoardEnv,
  avatarUrl: string,
): Promise<string | null> {
  try {
    const res = await fetch(avatarUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 5_000_000) return null;
    const stored = await putMedia(env, bytes, type);
    return stored.blobKey;
  } catch {
    return null;
  }
}

/**
 * Finishes a platform OAuth sign-in: verifies the handshake state,
 * exchanges the code, reads the real account from the platform, stores
 * the tokens, and only then marks the channel Connected. Used by both
 * the /api/oauth/callback endpoint (no session — the state carries the
 * owner) and the completeChannelOAuth action (session checked by the
 * caller against expectedUserId).
 */
export async function completeOAuth(
  db: Db,
  env: PostBoardEnv,
  args: { code: string; state: string; expectedUserId?: number },
): Promise<{ channel: ChannelDoc; platform: Platform }> {
  const stateRef = db.collection(COLLECTIONS.oauthStates).doc(args.state);
  const snap = await stateRef.get();
  if (!snap.exists) {
    throw new Error(
      "That sign-in link has expired or was already used. Start the connection again from the Channels page.",
    );
  }
  const st = snap.data() as OAuthStateDoc;
  // One-time use, whatever happens next.
  await stateRef.delete();
  if (
    args.expectedUserId != null &&
    st.userId !== args.expectedUserId
  ) {
    throw new Error("That sign-in was started from a different PostBoard account.");
  }
  const expMs = toDate(st.expiresAt)?.getTime() ?? 0;
  if (expMs <= Date.now()) {
    throw new Error("That sign-in took too long and expired. Start the connection again.");
  }
  const platform = st.platform;
  const def = oauthDef(platform);
  const creds = await getPlatformAppCreds(db, platform);
  if (!creds) {
    throw new Error(
      `The ${def.label} app details were removed before the sign-in finished, so it can't be completed. Save them again and reconnect.`,
    );
  }
  const tokens = await exchangeOAuthCode(
    platform,
    creds,
    args.code,
    st.redirectUri,
  );
  const profile = await fetchPlatformProfile(platform, tokens.accessToken);
  const publishToken = profile.publishToken ?? tokens.accessToken;
  const now = new Date();

  // Reuse the channel this sign-in was started for, or the channel
  // already connected to this same platform account; otherwise add a
  // new channel carrying the account's real name.
  let channel: ChannelDoc | null = null;
  if (st.channelId != null) {
    const csnap = await db
      .collection(COLLECTIONS.channels)
      .doc(String(st.channelId))
      .get();
    channel = csnap.exists ? (csnap.data() as ChannelDoc) : null;
    if (channel && channel.userId !== st.userId) channel = null;
  } else {
    const existing = await db
      .collection(COLLECTIONS.channelConnections)
      .where("userId", "==", st.userId)
      .where("platform", "==", platform)
      .where("accountId", "==", profile.accountId)
      .limit(1)
      .get();
    const existingChannelId = existing.docs[0]?.data()
      ? (existing.docs[0].data() as ChannelConnectionDoc).channelId
      : null;
    if (existingChannelId != null) {
      const csnap = await db
        .collection(COLLECTIONS.channels)
        .doc(String(existingChannelId))
        .get();
      channel = csnap.exists ? (csnap.data() as ChannelDoc) : null;
    }
  }
  if (!channel) {
    const id = await nextId(db, COLLECTIONS.channels);
    channel = {
      id,
      platform,
      handle: profile.name,
      displayName: profile.name,
      groupId: st.groupId,
      userId: st.userId,
      avatarBlobKey: null,
      connected: 1,
      connectionNote: null,
      scheduleJson: "",
      createdAt: Timestamp.now(),
    };
    await db.collection(COLLECTIONS.channels).doc(String(id)).set(channel);
  }
  const avatarKey = profile.avatarUrl
    ? await storePlatformAvatar(env, profile.avatarUrl)
    : null;
  const channelPatch: Partial<ChannelDoc> = {
    handle: profile.name,
    displayName: profile.name,
    connected: 1,
    connectionNote: `Connected as ${profile.name} — verified with ${def.label} on ${pktStamp(now)}.`,
    ...(avatarKey ? { avatarBlobKey: avatarKey } : {}),
  };
  await db
    .collection(COLLECTIONS.channels)
    .doc(String(channel.id))
    .update(channelPatch);
  channel = { ...channel, ...channelPatch };
  const conn: ChannelConnectionDoc = {
    channelId: channel.id,
    userId: st.userId,
    platform,
    accountId: profile.accountId,
    accountName: profile.name,
    accountAvatarUrl: profile.avatarUrl,
    accessToken: publishToken,
    refreshToken: tokens.refreshToken,
    tokenType: "Bearer",
    scope: tokens.scope,
    expiresAt: tokens.expiresIn
      ? Timestamp.fromDate(new Date(now.getTime() + tokens.expiresIn * 1000))
      : null,
    verifiedAt: Timestamp.fromDate(now),
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  };
  await db
    .collection(COLLECTIONS.channelConnections)
    .doc(String(channel.id))
    .set(conn);
  return { channel, platform };
}
