// PostBoard database schema — Postgres edition (Neon), for the standalone
// Vercel deployment. Same tables, columns and meaning as the Muse
// original's SQLite schema; only the dialect changed (SERIAL ids,
// TIMESTAMPTZ instants) so the data is portable.
import {
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const PLATFORMS = [
  "youtube",
  "instagram",
  "tiktok",
  "facebook",
  "threads",
  "x",
  "linkedin",
] as const;

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  googleName: text("google_name").notNull().default(""),
  displayName: text("display_name").notNull().default(""),
  googleAvatarUrl: text("google_avatar_url"),
  avatarBlobKey: text("avatar_blob_key"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const groups = pgTable("groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  userId: integer("user_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const channels = pgTable("channels", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  platform: text("platform", { enum: PLATFORMS }).notNull(),
  handle: text("handle").notNull(),
  displayName: text("display_name").notNull().default(""),
  groupId: integer("group_id"),
  avatarBlobKey: text("avatar_blob_key"),
  connected: integer("connected").notNull().default(1),
  connectionNote: text("connection_note"),
  scheduleJson: text("schedule_json").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const POST_STATUSES = [
  "draft",
  "queued",
  "scheduled",
  "publishing",
  "published",
  "partial",
  "failed",
] as const;

export const posts = pgTable("posts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  title: text("title").notNull().default(""),
  content: text("content").notNull(),
  hashtags: text("hashtags").notNull().default(""),
  mediaUrl: text("media_url").notNull().default(""),
  mediaBlobKey: text("media_blob_key"),
  mediaMime: text("media_mime"),
  mediaName: text("media_name"),
  linkUrl: text("link_url").notNull().default(""),
  firstComment: text("first_comment").notNull().default(""),
  libraryItemId: integer("library_item_id"),
  status: text("status", { enum: POST_STATUSES }).notNull().default("draft"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const TARGET_STATUSES = [
  "pending",
  "publishing",
  "published",
  "failed",
  "skipped",
] as const;

export const postTargets = pgTable("post_targets", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").notNull(),
  channelId: integer("channel_id").notNull(),
  platform: text("platform", { enum: PLATFORMS }).notNull(),
  handle: text("handle").notNull(),
  status: text("status", { enum: TARGET_STATUSES })
    .notNull()
    .default("pending"),
  externalUrl: text("external_url"),
  views: integer("views"),
  note: text("note"),
  error: text("error"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

export const libraryItems = pgTable("library_items", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  title: text("title").notNull(),
  mediaUrl: text("media_url").notNull().default(""),
  mediaBlobKey: text("media_blob_key"),
  mediaMime: text("media_mime"),
  mediaName: text("media_name"),
  source: text("source").notNull().default(""),
  durationLabel: text("duration_label").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
