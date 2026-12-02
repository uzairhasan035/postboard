// PostBoard database schema — Firestore edition, for the standalone
// Vercel deployment. Same collections, fields and meaning as the Muse
// original's tables; only the store changed (Firestore documents instead
// of SQL rows). Document ids are the string form of each document's
// integer `id` field (see nextId in db.ts), and instants are stored as
// Firestore Timestamps.
import type { Timestamp } from "./db.js";

export const PLATFORMS = [
  "youtube",
  "instagram",
  "tiktok",
  "facebook",
  "threads",
  "x",
  "linkedin",
] as const;
export type Platform = (typeof PLATFORMS)[number];

export const POST_STATUSES = [
  "draft",
  "queued",
  "scheduled",
  "publishing",
  "published",
  "partial",
  "failed",
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const TARGET_STATUSES = [
  "pending",
  "publishing",
  "published",
  "failed",
  "skipped",
] as const;
export type TargetStatus = (typeof TARGET_STATUSES)[number];

/** Firestore collection names — identical to the original table names. */
export const COLLECTIONS = {
  settings: "settings",
  users: "users",
  sessions: "sessions",
  groups: "groups",
  channels: "channels",
  posts: "posts",
  postTargets: "post_targets",
  libraryItems: "library_items",
  channelConnections: "channel_connections",
  oauthStates: "oauth_states",
} as const;

export interface SettingsDoc {
  key: string;
  value: string;
}

export interface UserDoc {
  id: number;
  email: string;
  googleName: string;
  displayName: string;
  googleAvatarUrl: string | null;
  avatarBlobKey: string | null;
  /** The account's IANA timezone (e.g. "Asia/Karachi"): the default zone
   * for new channels, email notifications and posting streaks. Absent on
   * accounts created before timezone support — read as Asia/Karachi. */
  timezone?: string;
  createdAt: Timestamp;
  lastLoginAt: Timestamp;
}

export interface SessionDoc {
  id: number;
  tokenHash: string;
  userId: number;
  createdAt: Timestamp;
  expiresAt: Timestamp;
}

export interface GroupDoc {
  id: number;
  name: string;
  userId: number | null;
  createdAt: Timestamp;
}

export interface ChannelDoc {
  id: number;
  userId: number | null;
  platform: Platform;
  handle: string;
  displayName: string;
  groupId: number | null;
  avatarBlobKey: string | null;
  connected: number;
  connectionNote: string | null;
  scheduleJson: string;
  createdAt: Timestamp;
}

export interface PostDoc {
  id: number;
  userId: number | null;
  title: string;
  content: string;
  platformCaptions: string;
  hashtags: string;
  mediaUrl: string;
  mediaBlobKey: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  /** Custom YouTube thumbnail for this post: the image file in Blob,
   * same contract as mediaBlobKey. Set in the composer when a YouTube
   * channel is picked and a video is attached; applied with
   * thumbnails.set after the video upload. Null = no custom thumbnail.
   * Posts saved before thumbnail support have no fields here — read
   * them with `?? null`. */
  thumbnailBlobKey: string | null;
  thumbnailMime: string | null;
  thumbnailName: string | null;
  linkUrl: string;
  firstComment: string;
  libraryItemId: number | null;
  status: PostStatus;
  scheduledAt: Timestamp | null;
  publishedAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PostTargetDoc {
  id: number;
  postId: number;
  channelId: number;
  platform: Platform;
  handle: string;
  status: TargetStatus;
  externalUrl: string | null;
  views: number | null;
  note: string | null;
  error: string | null;
  publishedAt: Timestamp | null;
  /** Facebook video id for a video whose upload finished but whose
   * processing was still pending. While set, the 15-minute trigger
   * re-checks the video's status instead of uploading again; cleared
   * as soon as the target settles (published or failed). Only ever
   * set on Facebook video targets. */
  facebookVideoId?: string | null;
  /** When this target entered "publishing" with a Facebook video
   * id (set when the upload finishes but processing is still
   * pending). The 15-minute re-check fails the target once it has
   * been stuck in "publishing" for over 2 hours, measured from
   * here; cleared when the target settles. Only ever set on
   * Facebook video targets. */
  publishingSince?: Timestamp | null;
}

/**
 * A real platform sign-in (OAuth) for one channel. Tokens live only in
 * this collection, on the server — never returned to the client. A
 * channel counts as genuinely Connected only while a document exists
 * here and its token verifies against the platform.
 */
export interface ChannelConnectionDoc {
  channelId: number;
  userId: number | null;
  platform: Platform;
  accountId: string;
  accountName: string;
  accountAvatarUrl: string | null;
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  scope: string;
  expiresAt: Timestamp | null;
  verifiedAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** Short-lived OAuth handshake record (10 minutes), keyed by `state`. */
export interface OAuthStateDoc {
  state: string;
  userId: number;
  platform: Platform;
  channelId: number | null;
  groupId: number | null;
  redirectUri: string;
  codeVerifier: string | null;
  createdAt: Timestamp;
  expiresAt: Timestamp;
}

export interface LibraryItemDoc {
  id: number;
  userId: number | null;
  title: string;
  mediaUrl: string;
  mediaBlobKey: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  source: string;
  durationLabel: string;
  createdAt: Timestamp;
}
